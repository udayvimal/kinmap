import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, TextField } from '../components/ui';
import {
  decodeConnectionCode,
  encodeConnectionCode,
  hasBuiltInConfig,
  normaliseUrl,
  validateConfig,
} from '../lib/config';
import { testConnection } from '../lib/supabase';
import { colors, font, space } from '../lib/theme';
import { useAuth } from '../providers/AuthProvider';

/**
 * Lets the user point the app at their (free) Supabase project at run time,
 * either by pasting a connection code from a family member or entering the
 * project URL and anon key.
 */
export default function ServerSetup() {
  const { configure, config, session, signOut } = useAuth();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [url, setUrl] = useState(config?.url ?? '');
  const [key, setKey] = useState(config?.anonKey ?? '');
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(!!config);

  useEffect(() => {
    // Offer to paste a connection code that is already on the clipboard.
    Clipboard.getStringAsync()
      .then((s) => {
        if (!config && decodeConnectionCode(s)) setCode(s.trim());
      })
      .catch(() => {});
  }, [config]);

  const save = async (cfgUrl: string, cfgKey: string) => {
    setError(null);
    const cfg = { url: normaliseUrl(cfgUrl), anonKey: cfgKey.trim() };
    const invalid = validateConfig(cfg);
    if (invalid) return setError(invalid);
    const problem = await testConnection(cfg);
    if (problem) return setError(problem);
    const changingServer = !!config && config.url !== cfg.url;
    if (changingServer && session) await signOut();
    await configure(cfg);
    if (router.canGoBack()) router.back();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.iconWrap}>
            <Ionicons name="server" size={30} color={colors.primary} />
          </View>
          <Text style={font.h1}>Connect your family server</Text>
          <Text style={[font.body, styles.lead]}>
            Kinmap stores your family's data on your own free Supabase project — no ads, no data brokers.
            {hasBuiltInConfig ? ' This app already has a server built in; change it only if you know you need to.' : ''}
          </Text>

          {!manual ? (
            <Card style={styles.card}>
              <TextField
                label="Connection code"
                icon="key-outline"
                placeholder="KM1.…"
                autoCapitalize="none"
                autoCorrect={false}
                value={code}
                onChangeText={setCode}
                error={error}
              />
              <Text style={[font.small, { marginBottom: space.lg }]}>
                Ask the family member who set up Kinmap to open Settings → Server → “Copy connection code”.
              </Text>
              <Button
                title="Connect"
                icon="link"
                onPress={async () => {
                  const cfg = decodeConnectionCode(code);
                  if (!cfg) return setError('That does not look like a Kinmap connection code.');
                  await save(cfg.url, cfg.anonKey);
                }}
              />
              <Button title="Enter URL and key instead" variant="ghost" onPress={() => setManual(true)} style={{ marginTop: 6 }} />
            </Card>
          ) : (
            <Card style={styles.card}>
              <TextField
                label="Project URL"
                icon="globe-outline"
                placeholder="https://xxxx.supabase.co"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={url}
                onChangeText={setUrl}
              />
              <TextField
                label="Anon / publishable key"
                icon="key-outline"
                placeholder="eyJhbGciOi… or sb_publishable_…"
                autoCapitalize="none"
                autoCorrect={false}
                value={key}
                onChangeText={setKey}
                error={error}
              />
              <Button title="Save and connect" icon="checkmark" onPress={() => save(url, key)} />
              <Button title="Use a connection code" variant="ghost" onPress={() => setManual(false)} style={{ marginTop: 6 }} />
            </Card>
          )}

          {config && (
            <Card style={[styles.card, { marginTop: space.lg }]}>
              <Text style={font.h3}>Share with family</Text>
              <Text style={[font.small, { marginVertical: space.sm }]}>
                Copy this code and send it to family members so their app connects to the same server.
              </Text>
              <Button
                title="Copy connection code"
                icon="copy-outline"
                variant="secondary"
                onPress={async () => {
                  await Clipboard.setStringAsync(encodeConnectionCode(config));
                  Alert.alert('Copied', 'Connection code copied to the clipboard.');
                }}
              />
            </Card>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xl, paddingTop: space.xxl },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
  },
  lead: { color: colors.textMuted, marginTop: space.sm, marginBottom: space.xl, lineHeight: 22 },
  card: { padding: space.lg },
});
