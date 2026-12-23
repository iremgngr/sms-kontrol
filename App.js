import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  sendSms,
  startListening,
  stopListening,
  addSmsListener,
} from './modules/sms-bridge';

// Numaradaki rakam dışı karakterleri atıp son 10 haneyi döndürür
// (+90 532..., 0532..., 532... hepsi aynı sonucu verir).
const last10 = (num) => String(num || '').replace(/\D/g, '').slice(-10);

const SMS_PERMISSIONS = [
  PermissionsAndroid.PERMISSIONS.SEND_SMS,
  PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
  PermissionsAndroid.PERMISSIONS.READ_SMS,
];

async function requestSmsPermissions() {
  if (Platform.OS !== 'android') return false;
  const result = await PermissionsAndroid.requestMultiple(SMS_PERMISSIONS);
  return SMS_PERMISSIONS.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

function ControlPanel() {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [mask, setMask] = useState(0); // 0 ile 255 arası değer
  const [lastStatus, setLastStatus] = useState('Henüz durum sorgulanmadı.');
  const [permissionsOk, setPermissionsOk] = useState(false);
  const [sending, setSending] = useState(false);

  // Dinleyici her yeniden render'da yeniden kurulmasın diye güncel numarayı ref'te tut
  const phoneRef = useRef(phoneNumber);
  useEffect(() => {
    phoneRef.current = phoneNumber;
  }, [phoneNumber]);

  // Açılışta izinleri iste, verilirse gelen SMS dinleyicisini başlat
  useEffect(() => {
    let subscription;
    let listening = false;

    (async () => {
      try {
        const granted = await requestSmsPermissions();
        setPermissionsOk(granted);
        if (!granted) {
          Alert.alert(
            'İzin Gerekli',
            'SMS gönderip alabilmek için SMS izinlerini vermeniz gerekiyor.'
          );
          return;
        }

        subscription = addSmsListener(({ sender, body }) => {
          const target = last10(phoneRef.current);
          if (!target || last10(sender) !== target) return; // yalnızca hedef numara
          const time = new Date().toLocaleTimeString('tr-TR');
          setLastStatus(`[${time}] ${sender}:\n${body}`);
        });
        startListening();
        listening = true;
      } catch (e) {
        Alert.alert('Hata', `SMS dinleyici başlatılamadı: ${e?.message ?? e}`);
      }
    })();

    return () => {
      subscription?.remove();
      if (listening) stopListening();
    };
  }, []);

  // İlgili biti (0..7) tersine çevirir
  const toggleBit = (bitIndex) => {
    setMask((prev) => prev ^ (1 << bitIndex));
  };

  // Tüm butonları kapat (0 yap)
  const clearAll = () => setMask(0);

  // Tüm butonları aç (255 yap)
  const selectAll = () => setMask(255);

  // 8 bitlik binary gösterim (ör: 10110001)
  const binaryString = mask.toString(2).padStart(8, '0');

  const ensureReady = useCallback(async () => {
    if (!phoneNumber.trim()) {
      Alert.alert('Eksik Bilgi', 'Lütfen önce hedef telefon numarasını girin.');
      return false;
    }
    if (!permissionsOk) {
      const granted = await requestSmsPermissions();
      setPermissionsOk(granted);
      if (!granted) {
        Alert.alert('İzin Gerekli', 'SMS izinleri verilmeden işlem yapılamaz.');
        return false;
      }
      try {
        startListening();
      } catch {}
    }
    return true;
  }, [phoneNumber, permissionsOk]);

  const send = async (message) => {
    setSending(true);
    try {
      await sendSms(phoneNumber.trim(), message);
      return true;
    } catch (e) {
      Alert.alert('Gönderim Hatası', e?.message ?? String(e));
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSendCommand = async () => {
    if (sending || !(await ensureReady())) return;
    if (await send(String(mask))) {
      Alert.alert('Gönderildi', `${phoneNumber} numarasına "${mask}" (${binaryString}) gönderildi.`);
    }
  };

  const handleCheckStatus = async () => {
    if (sending || !(await ensureReady())) return;
    if (await send('DURUM')) {
      setLastStatus(`${phoneNumber} numarasına DURUM sorgusu gönderildi. Yanıt bekleniyor...`);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>SMS Kontrol Paneli</Text>
        <Text style={styles.subtitle}>Faz 1 — 8 Bit Kontrol</Text>

        {/* Hedef Numara Girişi */}
        <View style={styles.card}>
          <Text style={styles.label}>Hedef Telefon Numarası</Text>
          <TextInput
            style={styles.input}
            placeholder="Örn: 05XXXXXXXXX"
            placeholderTextColor="#888"
            keyboardType="phone-pad"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
          />
        </View>

        {/* Anlık Bitmask ve Binary Özeti */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>Gönderilecek Sayı</Text>
            <Text style={styles.summaryValue}>{mask}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>Bit (Binary)</Text>
            <Text style={styles.binaryValue}>{binaryString}</Text>
          </View>
        </View>

        {/* Hızlı Seçim Butonları */}
        <View style={styles.quickActions}>
          <TouchableOpacity style={styles.smallBtn} onPress={selectAll}>
            <Text style={styles.smallBtnText}>Hepsini Aç (255)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.smallBtn} onPress={clearAll}>
            <Text style={styles.smallBtnText}>Hepsini Kapat (0)</Text>
          </TouchableOpacity>
        </View>

        {/* 8 Adet Kontrol Butonu */}
        <View style={styles.grid}>
          {Array.from({ length: 8 }).map((_, i) => {
            const isActive = (mask & (1 << i)) !== 0;
            const bitValue = 1 << i;
            return (
              <TouchableOpacity
                key={i}
                style={[styles.gridBtn, isActive && styles.gridBtnActive]}
                onPress={() => toggleBit(i)}
                activeOpacity={0.7}
              >
                <Text style={[styles.gridBtnTitle, isActive && styles.textWhite]}>
                  Buton {i + 1}
                </Text>
                <Text style={[styles.gridBtnSub, isActive && styles.textWhite]}>
                  {isActive ? 'AÇIK (1)' : 'KAPALI (0)'}
                </Text>
                <Text style={[styles.bitBadge, isActive && styles.textWhite]}>
                  Değer: {bitValue}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Gönder Butonu */}
        <TouchableOpacity
          style={[styles.sendBtn, sending && styles.btnDisabled]}
          onPress={handleSendCommand}
          disabled={sending}
        >
          <Text style={styles.sendBtnText}>
            {sending ? 'GÖNDERİLİYOR...' : `SMS GÖNDER (${mask})`}
          </Text>
        </TouchableOpacity>

        {/* Durum Sorgulama Kartı */}
        <View style={styles.card}>
          <Text style={styles.label}>Cihaz Durumu</Text>
          <Text style={styles.statusText}>{lastStatus}</Text>
          <TouchableOpacity
            style={[styles.statusBtn, sending && styles.btnDisabled]}
            onPress={handleCheckStatus}
            disabled={sending}
          >
            <Text style={styles.statusBtnText}>DURUM SORGULA</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ControlPanel />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2F4F7',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#101828',
    textAlign: 'center',
    marginTop: 8,
  },
  subtitle: {
    fontSize: 13,
    color: '#667085',
    textAlign: 'center',
    marginBottom: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    elevation: 2,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#344054',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D0D5DD',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#101828',
    backgroundColor: '#FAFAFA',
  },
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: '#101828',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    justifyContent: 'space-around',
  },
  summaryBox: {
    alignItems: 'center',
  },
  summaryLabel: {
    color: '#98A2B3',
    fontSize: 12,
    marginBottom: 4,
  },
  summaryValue: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: 'bold',
  },
  binaryValue: {
    color: '#32D583',
    fontSize: 22,
    fontWeight: 'bold',
    fontVariant: ['tabular-nums'],
    marginTop: 6,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 10,
  },
  smallBtn: {
    flex: 1,
    backgroundColor: '#E4E7EC',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  smallBtnText: {
    color: '#344054',
    fontWeight: '600',
    fontSize: 13,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  gridBtn: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: '#EAECF0',
    elevation: 1,
  },
  gridBtnActive: {
    backgroundColor: '#12B76A',
    borderColor: '#039855',
  },
  gridBtnTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#101828',
  },
  gridBtnSub: {
    fontSize: 13,
    fontWeight: '600',
    color: '#667085',
    marginTop: 4,
  },
  bitBadge: {
    fontSize: 11,
    color: '#98A2B3',
    marginTop: 4,
  },
  textWhite: {
    color: '#FFFFFF',
  },
  sendBtn: {
    backgroundColor: '#1570EF',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 16,
    elevation: 2,
  },
  sendBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: 'bold',
  },
  statusText: {
    fontSize: 14,
    color: '#475467',
    marginBottom: 12,
    lineHeight: 20,
  },
  statusBtn: {
    backgroundColor: '#475467',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  statusBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
});