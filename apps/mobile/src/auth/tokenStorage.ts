import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'bb.auth.accessToken';

// expo-secure-store has no web implementation; web is a dev/QA target only, so it falls back to
// AsyncStorage (localStorage). Native builds always use the OS keychain/keystore.
const useSecureStore = Platform.OS !== 'web';

export async function readAccessToken(): Promise<string | null> {
  return useSecureStore ? SecureStore.getItemAsync(TOKEN_KEY) : AsyncStorage.getItem(TOKEN_KEY);
}

export async function saveAccessToken(token: string): Promise<void> {
  if (useSecureStore) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await AsyncStorage.setItem(TOKEN_KEY, token);
}

export async function clearAccessToken(): Promise<void> {
  if (useSecureStore) await SecureStore.deleteItemAsync(TOKEN_KEY);
  else await AsyncStorage.removeItem(TOKEN_KEY);
}
