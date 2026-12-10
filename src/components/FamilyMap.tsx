import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { initials, statusColor } from '../lib/format';
import { colors } from '../lib/theme';
import type { Member } from '../lib/types';
import { buildMapHtml } from '../map/mapHtml';

export type MapHandle = {
  focus: (lat: number, lng: number, zoom?: number) => void;
  fitAll: () => void;
  focusPoint: (lat: number, lng: number) => void;
};

type PathPoint = { lat: number; lng: number };

type Props = {
  members?: Member[];
  myFix?: { lat: number; lng: number; accuracy: number | null } | null;
  selectedId?: string | null;
  path?: PathPoint[] | null;
  pathColor?: string;
  onSelect?: (userId: string) => void;
  onMapTap?: () => void;
  style?: ViewStyle;
};

const HTML = buildMapHtml();
// react-native-webview's prop types currently resolve to `never` with RN 0.88 typings; runtime is unaffected.
const WebViewView = WebView as unknown as React.ComponentType<any>;
const STALE_MS = 30 * 60_000;

export const FamilyMap = forwardRef<MapHandle, Props>(function FamilyMap(
  { members = [], myFix = null, selectedId = null, path = null, pathColor, onSelect, onMapTap, style },
  ref,
) {
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);

  const run = useCallback(
    (js: string) => {
      if (ready) web.current?.injectJavaScript(`try{${js}}catch(e){};true;`);
    },
    [ready],
  );

  useImperativeHandle(
    ref,
    () => ({
      focus: (lat, lng, zoom) => run(`kinmap.focus(${lat},${lng},${zoom ?? 16})`),
      fitAll: () => run('kinmap.fitAll()'),
      focusPoint: (lat, lng) => run(`kinmap.focusPoint(${lat},${lng})`),
    }),
    [run],
  );

  const payload = useMemo(() => {
    const now = Date.now();
    return members
      .filter((m) => m.location?.lat != null && m.location?.lng != null && m.location.sharing_enabled)
      .map((m) => ({
        id: m.userId,
        lat: m.location!.lat,
        lng: m.location!.lng,
        accuracy: m.location!.accuracy,
        initials: initials(m.profile.display_name),
        color: m.profile.avatar_color,
        statusColor: m.activeSos ? colors.danger : statusColor[m.status],
        stale: m.location!.recorded_at ? now - new Date(m.location!.recorded_at).getTime() > STALE_MS : true,
        sos: !!m.activeSos,
      }));
  }, [members]);

  useEffect(() => {
    run(`kinmap.setMembers(${JSON.stringify(payload)})`);
  }, [payload, run]);

  useEffect(() => {
    run(`kinmap.select(${JSON.stringify(selectedId)})`);
  }, [selectedId, run]);

  useEffect(() => {
    run(`kinmap.setMe(${JSON.stringify(myFix)})`);
  }, [myFix?.lat, myFix?.lng, myFix?.accuracy, run]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (path !== null) run(`kinmap.setPath(${JSON.stringify(path)}, ${JSON.stringify(pathColor ?? colors.primary)})`);
  }, [path, pathColor, run]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg.type === 'ready') setReady(true);
      else if (msg.type === 'select') onSelect?.(msg.id);
      else if (msg.type === 'mapTap') onMapTap?.();
      else if (msg.type === 'error') console.warn('[map]', msg.message);
    } catch {}
  };

  return (
    <View style={[styles.wrap, style]}>
      <WebViewView
        ref={web}
        originWhitelist={['*']}
        source={{ html: HTML, baseUrl: 'https://kinmap.local/' }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        overScrollMode="never"
        style={styles.web}
        onContentProcessDidTerminate={() => {
          setReady(false);
          web.current?.reload();
        }}
        onRenderProcessGone={() => {
          setReady(false);
          web.current?.reload();
        }}
      />
      {!ready && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.primary} />
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#E8ECF2', overflow: 'hidden' },
  web: { flex: 1, backgroundColor: 'transparent' },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
