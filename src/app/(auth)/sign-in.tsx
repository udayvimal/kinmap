import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AuthShell } from '../../components/AuthShell';
import { Banner, Button, TextField } from '../../components/ui';
import { colors, font, space } from '../../lib/theme';
import { useAuth } from '../../providers/AuthProvider';
import { useSharing } from '../../providers/SharingProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignIn() {
  const { signIn } = useAuth();
  const { online } = useSharing();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});

  const submit = async () => {
    const e: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) e.email = 'Enter a valid email address';
    if (password.length < 6) e.password = 'Password must be at least 6 characters';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      await signIn(email, password);
    } catch (err: any) {
      setErrors({ form: err.message });
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to see your family on the map.">
      {!online && (
        <View style={{ marginBottom: space.lg }}>
          <Banner tone="warning" icon="cloud-offline" text="You're offline. Connect to the internet to sign in." />
        </View>
      )}
      <TextField
        label="Email"
        icon="mail-outline"
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
      />
      <TextField
        label="Password"
        icon="lock-closed-outline"
        placeholder="Your password"
        secure
        autoComplete="password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        onSubmitEditing={submit}
      />
      {!!errors.form && (
        <View style={{ marginBottom: space.lg }}>
          <Banner tone="danger" icon="alert-circle" text={errors.form} />
        </View>
      )}
      <Button title="Sign in" onPress={submit} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: space.xl }}>
        <Text style={font.body}>New to Kinmap? </Text>
        <Link href="/sign-up" replace asChild>
          <Pressable hitSlop={8}>
            <Text style={[font.bodyStrong, { color: colors.primary }]}>Create an account</Text>
          </Pressable>
        </Link>
      </View>
      <View style={{ flex: 1 }} />
      <Pressable onPress={() => router.push('/server-setup')} style={{ alignSelf: 'center', marginTop: 40 }} hitSlop={8}>
        <Text style={[font.small, { color: colors.textFaint }]}>Server settings</Text>
      </Pressable>
    </AuthShell>
  );
}
