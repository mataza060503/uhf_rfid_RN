import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Alert,
  SafeAreaView,
  StatusBar,
  Switch,
  NativeModules, 
  NativeEventEmitter
} from 'react-native';

import LanguageSelector from '../../components/language-selector'

import { useTranslation } from "react-i18next";

const { RfidScanner } = NativeModules;

interface TagData {
  tagId: string;
  rssi: number;
  memId?: string;
  timestamp: string;
  basket: any | null;   
  count?: number;
}

type ScanMode = 'SINGLE' | 'CONTINUOUS';

export default function App() {
  const [isInitialized, setIsInitialized] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [tags, setTags] = useState<TagData[]>([]);
  const [status, setStatus] = useState('Ready');
  const [powerLevel, setPowerLevel] = useState(30);
  
  // New scan mode states
  const [scanMode, setScanMode] = useState<ScanMode>('CONTINUOUS');
  const [uniqueOnly, setUniqueOnly] = useState(true);

  // i18n init
  const { t } = useTranslation();

  useEffect(() => {
    // Debug logging
    console.log('=== RfidScanner Module Check ===');
    console.log('Module exists:', RfidScanner !== undefined);
    console.log('Module:', RfidScanner);

    if (!RfidScanner) {
      Alert.alert('Error', 'RfidScanner module not found!');
      return;
    }

    const eventEmitter = new NativeEventEmitter(RfidScanner);

    async function fetchBasketInfo(tagId: string) {
      try {
        const url = `http://172.18.55.218:8000/wh_former/uhf/basket?tagId=${tagId}`;
        console.log("Fetching basket:", url);

        const res = await fetch(url);
        const json = await res.json();

        return json.data && json.data.length > 0 ? json.data[0] : null;
      } catch (err) {
        console.error("Basket fetch error:", err);
        return null;
      }
    }


    const tagSubscription = eventEmitter.addListener(
      'onTagScanned',
      async (tag: Omit<TagData, 'timestamp' | 'count'>) => {

        console.log("Tag scanned:", tag);

        // ---- SKIP unwanted tags ----
        if (tag.tagId.length < 12 || tag.tagId.length > 20 || tag.tagId.startsWith("E")) {
          console.log("Skipped tag:", tag.tagId);
          return;
        }
        
        // Fetch basket data from Django API
        const basketInfo = await fetchBasketInfo(tag.tagId);

        const newTag: TagData = {
          ...tag,
          timestamp: new Date().toLocaleTimeString(),
          basket: basketInfo,       // <-- attach API result into tag
        };

        setTags((prevTags) => {
          const existingIndex = prevTags.findIndex(t => t.tagId === newTag.tagId);

          if (existingIndex !== -1) {
            const updated = [...prevTags];
            updated[existingIndex] = {
              ...updated[existingIndex],
              rssi: newTag.rssi,
              timestamp: newTag.timestamp,
              count: (updated[existingIndex].count || 1) + 1,
              basket: basketInfo ?? updated[existingIndex].basket,
            };
            return updated;
          } else {
            return [{ ...newTag, count: 1 }, ...prevTags];
          }
        });
      }
    );

    const statusSubscription = eventEmitter.addListener(
      'onConnectionStatusChange',
      (status: string) => {
        console.log('Status changed:', status);
        setStatus(status);
        
        if (status === 'CONNECTED') {
          setIsConnected(true);
        } else if (status === 'DISCONNECTED') {
          setIsConnected(false);
          setIsScanning(false);
        } else if (status === 'SCAN_STOPPED') {
          setIsScanning(false);
        }
      }
    );

    const errorSubscription = eventEmitter.addListener(
      'onError',
      (error: string) => {
        console.error('RFID Error:', error);
        Alert.alert('Error', error);
      }
    );

    return () => {
      tagSubscription.remove();
      statusSubscription.remove();
      errorSubscription.remove();
    };
  }, []);

  const handleInit = async () => {
    try {
      setStatus('Initializing...');
      await RfidScanner.init();
      setIsInitialized(true);
      Alert.alert('Success', 'RFID Scanner initialized');
    } catch (error: any) {
      Alert.alert('Init Failed', error.message);
      setStatus('Init failed');
    }
  };

  const handleConnect = async () => {
    try {
      setStatus('Connecting...');
      await RfidScanner.connect();
      Alert.alert('Success', 'Connected to RFID scanner');
    } catch (error: any) {
      Alert.alert('Connection Failed', error.message);
      setStatus('Connection failed');
    }
  };

  const handleDisconnect = async () => {
    try {
      if (isScanning) {
        await RfidScanner.stopScan();
      }
      await RfidScanner.disconnect();
      setIsConnected(false);
      Alert.alert('Success', 'Disconnected');
    } catch (error: any) {
      Alert.alert('Disconnect Failed', error.message);
    }
  };

  const handleStartScan = async () => {
    try {
      await RfidScanner.startScan(scanMode, uniqueOnly);
      setIsScanning(true);
      setStatus(`Scanning (${scanMode})...`);
    } catch (error: any) {
      Alert.alert('Start Scan Failed', error.message);
    }
  };

  const handleStopScan = async () => {
    try {
      await RfidScanner.stopScan();
      setIsScanning(false);
      setStatus('Scan stopped');
    } catch (error: any) {
      Alert.alert('Stop Scan Failed', error.message);
    }
  };

  const handleSetPower = async () => {
    try {
      await RfidScanner.setPower(powerLevel);
      Alert.alert('Success', `Power set to ${powerLevel} dBm`);
    } catch (error: any) {
      Alert.alert('Set Power Failed', error.message);
    }
  };

  const handleReadTag = async () => {
    if (tags.length === 0) {
      Alert.alert('No Tags', 'Scan a tag first');
      return;
    }

    const tagId = tags[0].tagId;
    try {
      setStatus('Reading tag data...');
      const data = await RfidScanner.readTagData(tagId, 3, 0, 6, '00000000');
      Alert.alert('Tag Data', `Data: ${data}`);
      setStatus('Read complete');
    } catch (error: any) {
      Alert.alert('Read Failed', error.message);
      setStatus('Read failed');
    }
  };

  const handleClearTags = async () => {
    setTags([]);
    try {
      await RfidScanner.clearSeenTags();
    } catch (error) {
      console.error('Error clearing seen tags:', error);
    }
  };

  const increasePower = () => {
    if (powerLevel < 33) setPowerLevel(powerLevel + 1);
  };

  const decreasePower = () => {
    if (powerLevel > 0) setPowerLevel(powerLevel - 1);
  };

  return (
    <SafeAreaView style={styles.container}>
      <LanguageSelector />
      <StatusBar barStyle="dark-content" />

      <View>
        <Text>{t("hello")}</Text>
        <Text>{t("welcome")}</Text>
      </View>
      
      <View style={styles.header}>
        <Text style={styles.title}>RFID Scanner Test</Text>
        <Text style={styles.status}>Status: {status}</Text>
      </View>

      <ScrollView style={styles.content}>
        {/* Connection Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Connection</Text>
          
          <TouchableOpacity
            style={[styles.button, isInitialized && styles.buttonDisabled]}
            onPress={handleInit}
            disabled={isInitialized}
          >
            <Text style={styles.buttonText}>
              {isInitialized ? '✓ Initialized' : 'Initialize'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.button,
              !isInitialized && styles.buttonDisabled,
              isConnected && styles.buttonSuccess,
            ]}
            onPress={isConnected ? handleDisconnect : handleConnect}
            disabled={!isInitialized}
          >
            <Text style={styles.buttonText}>
              {isConnected ? 'Disconnect' : 'Connect'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Scan Mode Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Scan Mode</Text>
          
          <View style={styles.modeSelector}>
            <TouchableOpacity
              style={[
                styles.modeButton,
                scanMode === 'SINGLE' && styles.modeButtonActive,
                isScanning && styles.buttonDisabled,
              ]}
              onPress={() => setScanMode('SINGLE')}
              disabled={isScanning}
            >
              <Text style={[
                styles.modeButtonText,
                scanMode === 'SINGLE' && styles.modeButtonTextActive,
              ]}>
                Single
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeButton,
                scanMode === 'CONTINUOUS' && styles.modeButtonActive,
                isScanning && styles.buttonDisabled,
              ]}
              onPress={() => setScanMode('CONTINUOUS')}
              disabled={isScanning}
            >
              <Text style={[
                styles.modeButtonText,
                scanMode === 'CONTINUOUS' && styles.modeButtonTextActive,
              ]}>
                Continuous
              </Text>
            </TouchableOpacity>
          </View>

          {scanMode === 'CONTINUOUS' && (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Unique Tags Only</Text>
              <Switch
                value={uniqueOnly}
                onValueChange={setUniqueOnly}
                disabled={isScanning}
              />
            </View>
          )}
        </View>

        {/* Scanning Controls */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Scanning</Text>
          
          <TouchableOpacity
            style={[
              styles.button,
              styles.buttonPrimary,
              (!isConnected || isScanning) && styles.buttonDisabled,
            ]}
            onPress={handleStartScan}
            disabled={!isConnected || isScanning}
          >
            <Text style={styles.buttonText}>
              Start {scanMode === 'SINGLE' ? 'Single' : 'Continuous'} Scan
            </Text>
          </TouchableOpacity>

          {scanMode === 'CONTINUOUS' && (
            <TouchableOpacity
              style={[
                styles.button,
                styles.buttonDanger,
                !isScanning && styles.buttonDisabled,
              ]}
              onPress={handleStopScan}
              disabled={!isScanning}
            >
              <Text style={styles.buttonText}>Stop Scan</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Power Control */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Power: {powerLevel} dBm</Text>
          
          <View style={styles.powerControls}>
            <TouchableOpacity
              style={[styles.powerButton, powerLevel <= 0 && styles.buttonDisabled]}
              onPress={decreasePower}
              disabled={powerLevel <= 0}
            >
              <Text style={styles.buttonText}>-</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.buttonSmall, !isConnected && styles.buttonDisabled]}
              onPress={handleSetPower}
              disabled={!isConnected}
            >
              <Text style={styles.buttonText}>Set Power</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.powerButton, powerLevel >= 33 && styles.buttonDisabled]}
              onPress={increasePower}
              disabled={powerLevel >= 33}
            >
              <Text style={styles.buttonText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tag Operations */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Tag Operations</Text>
          
          <TouchableOpacity
            style={[styles.button, tags.length === 0 && styles.buttonDisabled]}
            onPress={handleReadTag}
            disabled={tags.length === 0}
          >
            <Text style={styles.buttonText}>Read First Tag</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.buttonWarning]}
            onPress={handleClearTags}
          >
            <Text style={styles.buttonText}>Clear Tags ({tags.length})</Text>
          </TouchableOpacity>
        </View>

        {/* Tag List */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Scanned Tags ({tags.length}) 
            {uniqueOnly && scanMode === 'CONTINUOUS' && ' - Unique Only'}
          </Text>
          
          {tags.length === 0 ? (
            <Text style={styles.emptyText}>No tags scanned yet</Text>
          ) : (
            tags.slice(0, 20).map((tag, index) => (
              <View key={`${tag.tagId}-${index}`} style={styles.tagItem}>
                <View style={styles.tagHeader}>
                  <Text style={styles.tagId}>{tag.tagId}</Text>
                  {tag.count && tag.count > 1 && (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>×{tag.count}</Text>
                    </View>
                  )}
                </View>

                {/* Basket Data */}
                {tag.basket && (
                  <View style={{ marginTop: 5 }}>
                    <Text style={styles.tagMeta}>Vendor: {tag.basket.basket_vendor}</Text>
                    <Text style={styles.tagMeta}>Capacity: {tag.basket.basket_capacity}</Text>
                    <Text style={styles.tagMeta}>Size: {tag.basket.former_size}</Text>
                  </View>
                )}

                <View style={styles.tagInfo}>
                  <Text style={styles.tagMeta}>RSSI: {tag.rssi}</Text>
                  <Text style={styles.tagMeta}>{tag.timestamp}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    backgroundColor: '#2196F3',
    padding: 20,
    paddingTop: 10,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 5,
  },
  status: {
    fontSize: 14,
    color: '#fff',
    opacity: 0.9,
  },
  content: {
    flex: 1,
    padding: 15,
  },
  section: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 15,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    color: '#333',
  },
  modeSelector: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 15,
  },
  modeButton: {
    flex: 1,
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#f0f0f0',
    borderWidth: 2,
    borderColor: '#e0e0e0',
  },
  modeButtonActive: {
    backgroundColor: '#E3F2FD',
    borderColor: '#2196F3',
  },
  modeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
  },
  modeButtonTextActive: {
    color: '#2196F3',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  switchLabel: {
    fontSize: 16,
    color: '#333',
  },
  button: {
    backgroundColor: '#2196F3',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10,
  },
  buttonSmall: {
    flex: 1,
    marginHorizontal: 10,
  },
  buttonPrimary: {
    backgroundColor: '#4CAF50',
  },
  buttonSuccess: {
    backgroundColor: '#4CAF50',
  },
  buttonDanger: {
    backgroundColor: '#f44336',
  },
  buttonWarning: {
    backgroundColor: '#FF9800',
  },
  buttonDisabled: {
    backgroundColor: '#ccc',
    opacity: 0.6,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  powerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  powerButton: {
    backgroundColor: '#2196F3',
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    textAlign: 'center',
    color: '#999',
    fontStyle: 'italic',
    padding: 20,
  },
  tagItem: {
    backgroundColor: '#f9f9f9',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50',
  },
  tagHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  tagId: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    fontFamily: 'monospace',
    flex: 1,
  },
  countBadge: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  countBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  tagInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tagMeta: {
    fontSize: 12,
    color: '#666',
  },
  tagMem: {
    fontSize: 12,
    color: '#2196F3',
    fontFamily: 'monospace',
    marginTop: 5,
  },
});