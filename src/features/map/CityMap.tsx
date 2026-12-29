import { Camera, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useImperativeHandle, useRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';

import { MAX_ZOOM, MIN_ZOOM, type CameraView } from './followCamera';
import { mapStyle } from './mapStyle';

export type CityMapRef = { show: (view: CameraView) => void };
export type CityMapProps = {
  ref: Ref<CityMapRef>;
  initialView: CameraView;
  onLoad: () => void;
  onError: () => void;
};

/** The 3D city. It takes no touches itself; the screen above it drives the camera. */
export function CityMap({ ref, initialView, onLoad, onError }: CityMapProps) {
  const camera = useRef<CameraRef>(null);
  useImperativeHandle(ref, () => ({
    show: (view) => {
      try {
        camera.current?.setStop({ ...view, duration: 0 }).catch(() => {});
      } catch {
        // The native camera isn't attached yet; the next frame will catch up.
      }
    },
  }), []);

  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={mapStyle}
      dragPan={false}
      touchZoom={false}
      doubleTapZoom={false}
      doubleTapHoldZoom={false}
      touchRotate={false}
      touchPitch={false}
      attribution={false}
      logo={false}
      compass={false}
      scaleBar={false}
      onDidFinishLoadingMap={onLoad}
      onDidFailLoadingMap={onError}>
      <Camera ref={camera} initialViewState={initialView} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM} />
    </Map>
  );
}
