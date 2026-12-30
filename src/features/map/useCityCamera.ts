import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { GestureResponderEvent } from 'react-native';
import { useReducedMotion, useSharedValue } from 'react-native-reanimated';

import type { CityMapRef } from './CityMap';
import { FollowCamera, type CameraView, type LngLat } from './followCamera';

const DEG = 180 / Math.PI;
const TAP_MS = 400;
const TAP_SLIP = 10; // points a finger can drift and still be tapping
const NEAR_FEET = 48; // points; closer drags would whip the map around

type Finger = { pageX: number; pageY: number };

/** Runs the follow camera: one loop that only ticks while something is moving. */
export function useCityCamera(map: RefObject<CityMapRef | null>, start: LngLat, focus: { x: number; y: number }, onTap: (x: number, y: number) => void) {
  const reduced = useReducedMotion();
  const [camera] = useState(() => new FollowCamera(start));
  const [initialView] = useState(() => camera.view);
  const view = useSharedValue<CameraView>(initialView);
  const frame = useRef<number | null>(null);
  const lastFix = useRef(0);

  const show = useCallback(() => {
    const next = camera.view;
    view.set(next);
    map.current?.show(next);
  }, [camera, map, view]);

  const run = useCallback(() => {
    if (frame.current !== null) return;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const moving = camera.step(Math.min(0.1, (now - last) / 1000));
      last = now;
      show();
      frame.current = moving ? requestAnimationFrame(tick) : null;
    };
    frame.current = requestAnimationFrame(tick);
  }, [camera, show]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  const follow = useCallback((target: LngLat) => {
    const now = performance.now();
    camera.moveTo(target, reduced ? 0 : (now - lastFix.current) / 1000);
    lastFix.current = now;
    run();
  }, [camera, reduced, run]);

  const faceNorth = useCallback(() => {
    camera.faceNorth(reduced);
    run();
  }, [camera, reduced, run]);

  const { x: focusX, y: focusY } = focus;
  const touch = useMemo(() => {
    let previous: Finger[] = [];
    let speed = 0;
    let movedAt = 0;
    let tap: (Finger & { t: number }) | null = null; // null once it has turned into a drag

    /** Angle of a finger around the player, measured on the tilted ground. */
    const around = (f: Finger) => {
      const squash = Math.cos(camera.view.pitch / DEG);
      const dx = f.pageX - focusX;
      const dy = (f.pageY - focusY) / squash;
      return { angle: Math.atan2(dy, dx) * DEG, grip: Math.min(1, Math.hypot(dx, dy) / NEAR_FEET) };
    };
    const turn = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180;
    const fingers = (e: GestureResponderEvent): Finger[] =>
      e.nativeEvent.touches.slice(0, 2).map(({ pageX, pageY }) => ({ pageX, pageY }));

    return {
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: () => true,
      onResponderGrant: (e: GestureResponderEvent) => {
        camera.hold();
        previous = fingers(e);
        speed = 0;
        tap = previous.length === 1 ? { ...previous[0], t: e.nativeEvent.timestamp } : null;
      },
      onResponderMove: (e: GestureResponderEvent) => {
        const now = fingers(e);
        if (tap && (now.length !== 1 || Math.hypot(now[0].pageX - tap.pageX, now[0].pageY - tap.pageY) > TAP_SLIP)) tap = null;
        // A finger landing or lifting starts a new gesture, otherwise the map would jump.
        if (now.length && now.length === previous.length) {
          const seconds = Math.max(0.001, (e.nativeEvent.timestamp - movedAt) / 1000);
          if (now.length === 1) {
            const a = around(previous[0]);
            const b = around(now[0]);
            const degrees = -turn(a.angle, b.angle) * b.grip;
            camera.turnBy(degrees);
            speed = speed * 0.6 + (degrees / seconds) * 0.4;
          } else {
            const [p, q] = previous;
            const [r, s] = now;
            const apart = (a: Finger, b: Finger) => Math.max(1, Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY));
            const slope = (a: Finger, b: Finger) => Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) * DEG;
            camera.zoomBy(Math.log2(apart(r, s) / apart(p, q)));
            camera.turnBy(-turn(slope(p, q), slope(r, s)));
            speed = 0;
          }
          run();
        }
        movedAt = e.nativeEvent.timestamp;
        previous = now;
      },
      onResponderRelease: (e: GestureResponderEvent) => {
        const tapped = tap && e.nativeEvent.timestamp - tap.t < TAP_MS ? tap : null;
        if (tapped) onTap(tapped.pageX, tapped.pageY);
        const flicked = !tapped && e.nativeEvent.timestamp - movedAt < 60;
        if (flicked && !reduced) camera.release(speed);
        previous = [];
        run();
      },
      onResponderTerminate: () => {
        previous = [];
        tap = null;
      },
      onResponderTerminationRequest: () => false,
    };
  }, [camera, focusX, focusY, onTap, reduced, run]);

  return { view, initialView, show, follow, faceNorth, touch };
}
