import { requireNativeModule } from 'expo-modules-core';

// Kotlin tarafındaki Name("SmsBridge") ile eşleşir.
// Not: Expo SDK 52+ ile native modül nesnesinin kendisi bir EventEmitter'dır
// (globalThis.expo.EventEmitter). `new EventEmitter(SmsBridge)` artık native
// olaylara bağlanmaz; bu yüzden dinleyici doğrudan modül üzerinden eklenir.
const SmsBridge = requireNativeModule('SmsBridge');

/**
 * Arka planda (varsayılan SMS uygulamasını açmadan) SMS gönderir.
 * Uzun mesajlar otomatik olarak multipart gönderilir.
 * @returns {Promise<boolean>}
 */
export function sendSms(phoneNumber, message) {
  return SmsBridge.sendSms(String(phoneNumber), String(message));
}

/** Gelen SMS dinleyicisini (BroadcastReceiver) kaydeder. */
export function startListening() {
  return SmsBridge.startListening();
}

/** Gelen SMS dinleyicisinin kaydını siler. */
export function stopListening() {
  return SmsBridge.stopListening();
}

/**
 * Gelen her SMS için çağrılır: listener({ sender, body })
 * @returns {{ remove: () => void }}
 */
export function addSmsListener(listener) {
  return SmsBridge.addListener('onSmsReceived', listener);
}

export default SmsBridge;
