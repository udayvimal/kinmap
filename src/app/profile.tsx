import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar, Banner, Button, Card, TextField } from '../components/ui';
import { avatarPalette, colors, font, space } from '../lib/theme';
import { useAuth } from '../providers/AuthProvider';
import { useFamily } from '../providers/FamilyProvider';

export default function ProfileEdit() {
  const { profile, updateProfile, session } = useAuth();
  const { refresh } = useFamily();
  const router = useRouter();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [color, setColor] = useState(profile?.avatar_color ?? avatarPalette[0]);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (name.trim().length < 1 || name.trim().length > 40) return setError('Name must be 1–40 characters');
    const cleaned = phone.replace(/[^\d+]/g, '');
    if (cleaned && (cleaned.length < 7 || cleaned.length > 16)) return setError('Enter a valid phone number, or leave it empty');
    try {
      await updateProfile({ display_name: name.trim(), phone: cleaned || null, avatar_color: color });
      await refresh();
      router.back();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space.lg }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginBottom: space.xl }}>
          <Avatar name={name || '?'} color={color} size={84} />
          <View style={styles.palette}>
            {avatarPalette.map((c) => (
              <Pressable key={c} onPress={() => setColor(c)} style={[styles.swatch, { backgroundColor: c }]} accessibilityLabel={`Colour ${c}`}>
                {c === color && <Ionicons name="checkmark" size={18} color="#fff" />}
              </Pressable>
            ))}
          </View>
        </View>
        <Card style={{ padding: space.lg }}>
          <TextField label="Display name" icon="person-outline" value={name} onChangeText={setName} maxLength={40} />
          <TextField
            label="Phone number (optional)"
            icon="call-outline"
            placeholder="+91 98765 43210"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            maxLength={20}
          />
          <Text style={[font.small, { marginTop: -6, marginBottom: space.lg }]}>
            Lets family call or text you from the app during an SOS.
          </Text>
          <TextField label="Email" icon="mail-outline" value={session?.user.email ?? ''} editable={false} />
          {!!error && (
            <View style={{ marginBottom: space.lg }}>
              <Banner tone="danger" icon="alert-circle" text={error} />
            </View>
          )}
          <Button title="Save changes" onPress={save} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  palette: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: space.lg },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
