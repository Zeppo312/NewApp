/**
 * App-weiter Einstiegspunkt fuer `@react-native-async-storage/async-storage`.
 *
 * metro.config.js leitet jeden Import des Pakets hierher um - nur dieses Modul
 * selbst bekommt das Original. Auf iOS wird AsyncStorage so verpackt, dass
 * Zugriffe warten, solange iOS die Dateien per Data Protection sperrt
 * (Hintergrundstart vor dem ersten Entsperren), statt mit
 * "Failed to read storage file" abgelehnt zu werden. Details:
 * lib/protectedDataAsyncStorage.ts
 *
 * Dieses Modul muss allein in seinem Ordner liegen: Metro cacht Aufloesungen
 * pro Ordner des importierenden Moduls, und nur dieser Ordner bekommt das
 * Original-Paket.
 */
import BaseAsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { createProtectedDataAsyncStorage } from '../protectedDataAsyncStorage';

export { useAsyncStorage } from '@react-native-async-storage/async-storage';
export type { AsyncStorageStatic } from '@react-native-async-storage/async-storage';

const AsyncStorage =
  Platform.OS === 'ios'
    ? createProtectedDataAsyncStorage(BaseAsyncStorage, { appState: AppState })
    : BaseAsyncStorage;

export default AsyncStorage;
