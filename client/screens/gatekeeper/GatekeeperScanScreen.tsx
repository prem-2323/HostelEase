import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Dimensions, Platform, ScrollView, StyleSheet, TextInput, View, Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withRepeat,
  withTiming,
  withSequence,
  interpolate
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Location from "expo-location";
import { ThemedView } from "@/components/ThemedView";
import { ThemedText } from "@/components/ThemedText";
import { Button } from "@/components/Button";
import { LoadingOverlay } from "@/components/LoadingOverlay";
import { gateApiRequest } from "@/lib/gate-api";
import { BorderRadius, Colors, Shadows, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { FloatingBackground } from "@/components/FloatingBackground";
import { InstitutionWorkspaceCard } from "@/components/InstitutionWorkspaceCard";

const { width } = Dimensions.get("window");

type ScanResponse = {
  gatePass?: {
    reason?: string;
    expectedReturnTime?: string;
  };
};

const BlinkingGlow = ({ color, size = 12 }: { color: string; size?: number }) => {
  const opacity = useSharedValue(0.4);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1000 }),
        withTiming(0.4, { duration: 1000 })
      ),
      -1,
      true
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: interpolate(opacity.value, [0.4, 1], [1, 1.2]) }],
  }));

  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            ...Platform.select({
              web: {
                boxShadow: `0 0 ${size / 2}px ${color}`,
              },
              default: {
                shadowColor: color,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.8,
                shadowRadius: 6,
                elevation: 4,
              },
            }),
          },
          animatedStyle,
        ]}
      />
    </View>
  );
};

export default function GatekeeperScanScreen() {
  const { theme, isDark } = useTheme();
  const [token, setToken] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [scanMode, setScanMode] = useState<"exit" | "campus" | "hostel">("campus");
  const [lastScanState, setLastScanState] = useState<"IDLE" | "SUCCESS" | "ERROR">("IDLE");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [gettingLocation, setGettingLocation] = useState(false);
  const [inputMode, setInputMode] = useState<"camera" | "manual">(Platform.OS === "web" ? "manual" : "camera");
  const [cameraActive, setCameraActive] = useState(true);

  const [permission, requestPermission] = useCameraPermissions();
  const lastScannedRef = useRef<string>("");
  const scanCooldownRef = useRef<boolean>(false);

  const scanScale = useSharedValue(1);

  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchCurrentCoordinates = useCallback(async (showAlertOnError = true): Promise<{ latitude: number; longitude: number } | null> => {
    try {
      setGettingLocation(true);

      if (Platform.OS === "web") {
        return new Promise<{ latitude: number; longitude: number } | null>((resolve) => {
          if (!navigator.geolocation) {
            if (showAlertOnError) Alert.alert("Not Supported", "Geolocation is not supported by your browser.");
            resolve(null);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const { latitude: lat, longitude: lon } = pos.coords;
              setLatitude(String(lat));
              setLongitude(String(lon));
              setGettingLocation(false);
              resolve({ latitude: lat, longitude: lon });
            },
            (err) => {
              console.error("Web Geo Error:", err);
              if (showAlertOnError) Alert.alert("Web Location Error", "Could not get your location. Please check browser permissions.");
              setGettingLocation(false);
              resolve(null);
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
          );
        });
      }

      // Mobile (Expo)
      const enabled = await Location.hasServicesEnabledAsync();
      if (!enabled) {
        if (showAlertOnError) Alert.alert("GPS Disabled", "Please enable location services (GPS).");
        return null;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (showAlertOnError) Alert.alert("Permission Required", "Location permission is required.");
        return null;
      }

      // Try for last known position first (fast)
      let currentPosition = await Location.getLastKnownPositionAsync({});

      // If no last known position or it's old (more than 2 minutes), get fresh position
      if (!currentPosition || (Date.now() - currentPosition.timestamp > 120000)) {
        currentPosition = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
      }

      const nextLatitude = currentPosition.coords.latitude;
      const nextLongitude = currentPosition.coords.longitude;

      setLatitude(String(nextLatitude));
      setLongitude(String(nextLongitude));

      return { latitude: nextLatitude, longitude: nextLongitude };
    } catch (err) {
      console.error("Location Fetch Error:", err);
      if (showAlertOnError) {
        Alert.alert("Location Error", "Unable to fetch location. Please try again.");
      }
      return null;
    } finally {
      setGettingLocation(false);
    }
  }, []);

  useEffect(() => {
    if (scanMode !== "hostel") {
      return;
    }

    if (latitude.trim() && longitude.trim()) {
      return;
    }

    void fetchCurrentCoordinates(false);
  }, [fetchCurrentCoordinates, latitude, longitude, scanMode]);

  const runScan = useCallback(async (mode: "exit" | "campus" | "hostel", scannedToken?: string) => {
    const tokenToUse = scannedToken || token.trim();
    if (!tokenToUse) {
      Alert.alert("Input Required", "Please scan or paste the student's signed QR token.");
      return;
    }

    setLoading(true);
    setLastScanState("IDLE");

    try {
      const payload: { token: string; latitude?: number; longitude?: number } = {
        token: tokenToUse,
      };

      let resolvedLatitude = latitude.trim() ? Number(latitude.trim()) : NaN;
      let resolvedLongitude = longitude.trim() ? Number(longitude.trim()) : NaN;

      if (mode === "hostel") {
        if (Number.isNaN(resolvedLatitude) || Number.isNaN(resolvedLongitude)) {
          const coords = await fetchCurrentCoordinates(false);
          if (coords) {
            resolvedLatitude = coords.latitude;
            resolvedLongitude = coords.longitude;
          }
        }

        if (Number.isNaN(resolvedLatitude) || Number.isNaN(resolvedLongitude)) {
          throw new Error("Latitude and longitude are required for hostel entry. Please allow location permission or enter coordinates manually.");
        }
      }

      if (!Number.isNaN(resolvedLatitude)) payload.latitude = resolvedLatitude;
      if (!Number.isNaN(resolvedLongitude)) payload.longitude = resolvedLongitude;

      let endpoint = "/gate/scan/campus-entry";
      if (mode === "exit") endpoint = "/gate/scan/exit";
      else if (mode === "hostel") endpoint = "/gate/scan/hostel-entry";

      const response = await gateApiRequest("POST", endpoint, payload);
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Verification failed");

      setScanResult(data);
      setToken("");
      lastScannedRef.current = "";
      setLastScanState("SUCCESS");
      setErrorMessage(null);
      scanScale.value = withSpring(1.05, {}, () => {
        scanScale.value = withSpring(1);
      });
    } catch (error) {
      setLastScanState("ERROR");
      setErrorMessage(error instanceof Error ? error.message : "Unknown verification error");
      setScanResult(null);
    } finally {
      setLoading(false);
      // Re-enable camera scanning after cooldown
      setTimeout(() => {
        scanCooldownRef.current = false;
        setCameraActive(true);
      }, 3000);
    }
  }, [fetchCurrentCoordinates, latitude, longitude, token, scanScale]);

  const handleBarcodeScanned = useCallback(({ data }: { data: string }) => {
    // Prevent duplicate/rapid scans
    if (scanCooldownRef.current || loading) return;
    if (data === lastScannedRef.current) return;

    scanCooldownRef.current = true;
    lastScannedRef.current = data;
    setCameraActive(false);

    // Set the token and auto-verify
    setToken(data);
    void runScan(scanMode, data);
  }, [loading, runScan, scanMode]);

  const renderCameraScanner = () => {
    if (Platform.OS === "web") {
      return (
        <View style={styles.cameraFallback}>
          <Feather name="camera-off" size={40} color={theme.textSecondary} />
          <ThemedText secondary style={{ marginTop: 12, textAlign: "center" }}>
            Camera scanner not available on web.{"\n"}Use manual token input below.
          </ThemedText>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.cameraFallback}>
          <LoadingOverlay visible message="Requesting camera..." />
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.cameraFallback}>
          <Feather name="camera-off" size={40} color={theme.textSecondary} />
          <ThemedText secondary style={{ marginTop: 12, textAlign: "center" }}>
            Camera permission is required to scan QR codes.
          </ThemedText>
          <Button onPress={requestPermission} style={{ marginTop: 16 }} variant="primary">
            Grant Camera Access
          </Button>
        </View>
      );
    }

    return (
      <View style={styles.cameraContainer}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{
            barcodeTypes: ["qr"],
          }}
          onBarcodeScanned={cameraActive && !loading ? handleBarcodeScanned : undefined}
        />
        <View style={styles.cameraOverlay}>
          <View style={styles.scanFrame}>
            <View style={styles.cornerTL} />
            <View style={styles.cornerTR} />
            <View style={styles.cornerBL} />
            <View style={styles.cornerBR} />
          </View>
        </View>
        <View style={styles.cameraBadge}>
          <Feather name="maximize" size={14} color="#fff" />
          <ThemedText style={styles.cameraBadgeText}>
            {cameraActive ? "Point at student's QR code" : "Processing..."}
          </ThemedText>
        </View>
      </View>
    );
  };

  return (
    <ThemedView style={styles.container}>
      <FloatingBackground primaryColor={Colors.primary.main} secondaryColor={Colors.secondary.main} />

      {/* Unified Status Hub */}
      <Animated.View entering={FadeInDown.delay(50)} style={[styles.statusHub, { backgroundColor: theme.backgroundSecondary }]}>
        <View style={styles.hubLeft}>
          <View style={styles.hubDateWrap}>
            <ThemedText style={styles.hubTime}>{currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</ThemedText>
            <ThemedText type="caption" secondary style={styles.hubDate}>{currentTime.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</ThemedText>
          </View>
        </View>
        <View style={styles.hubDivider} />
        <View style={styles.hubRight}>
          <View style={styles.hubStatusRow}>
            <BlinkingGlow color={Colors.status.success} size={10} />
            <ThemedText style={[styles.hubStatusText, { color: Colors.status.success }]}>
              TERMINAL SECURE
            </ThemedText>
          </View>
          <ThemedText type="caption" secondary>Sentry Node Alpha-1</ThemedText>
        </View>
      </Animated.View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <ThemedText type="h1" style={styles.title}>Verification Terminal</ThemedText>
          <ThemedText type="body" secondary>Scan or manually enter student verification token</ThemedText>
        </View>

        <InstitutionWorkspaceCard />

        <View style={[styles.modeToggle, { backgroundColor: theme.backgroundSecondary }]}>
          {(["exit", "campus", "hostel"] as const).map((m) => (
            <Pressable
              key={m}
              style={[styles.modeBtn, scanMode === m && [styles.modeBtnActive, { backgroundColor: Colors.primary.main }]]}
              onPress={() => setScanMode(m)}
            >
              <Feather
                name={m === "exit" ? "log-out" : m === "campus" ? "navigation" : "home"}
                size={18}
                color={scanMode === m ? "#fff" : theme.textSecondary}
              />
              <ThemedText style={[styles.modeText, { color: scanMode === m ? "#fff" : theme.textSecondary }]}>
                {m.toUpperCase()}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {/* Input mode toggle */}
        <View style={[styles.inputToggle, { backgroundColor: theme.backgroundSecondary }]}>
          <Pressable
            style={[styles.inputToggleBtn, inputMode === "camera" && [styles.inputToggleBtnActive, { backgroundColor: Colors.secondary.main }]]}
            onPress={() => { setInputMode("camera"); setCameraActive(true); }}
          >
            <Feather name="camera" size={14} color={inputMode === "camera" ? "#fff" : theme.textSecondary} />
            <ThemedText style={[styles.inputToggleText, { color: inputMode === "camera" ? "#fff" : theme.textSecondary }]}>SCAN QR</ThemedText>
          </Pressable>
          <Pressable
            style={[styles.inputToggleBtn, inputMode === "manual" && [styles.inputToggleBtnActive, { backgroundColor: Colors.secondary.main }]]}
            onPress={() => setInputMode("manual")}
          >
            <Feather name="edit-3" size={14} color={inputMode === "manual" ? "#fff" : theme.textSecondary} />
            <ThemedText style={[styles.inputToggleText, { color: inputMode === "manual" ? "#fff" : theme.textSecondary }]}>MANUAL</ThemedText>
          </Pressable>
        </View>

        {/* QR Camera Scanner */}
        {inputMode === "camera" && (
          <Animated.View entering={FadeInDown.delay(100)} style={styles.scannerWrapper}>
            <View style={styles.scannerCard}>
              {renderCameraScanner()}
            </View>
            <View style={styles.scannerShadow} />
          </Animated.View>
        )}

        {/* Manual Token Input (fallback) */}
        {inputMode === "manual" && (
          <Animated.View entering={FadeInDown.delay(100)} style={[styles.consoleCard, { backgroundColor: theme.backgroundSecondary }]}>
            <View style={styles.tokenBox}>
              <ThemedText type="bodySmall" style={styles.label}>ENCRYPTED TOKEN DATA</ThemedText>
              <TextInput
                style={[styles.tokenInput, { color: theme.text, backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
                placeholder="Paste encrypted payload..."
                placeholderTextColor={theme.textSecondary}
                value={token}
                onChangeText={setToken}
                multiline
                numberOfLines={4}
              />
            </View>
          </Animated.View>
        )}

        {scanMode === "hostel" && (
          <Animated.View entering={SlideInUp} style={[styles.consoleCard, { marginTop: Spacing.md, backgroundColor: theme.backgroundSecondary }]}>
            <ThemedText type="bodySmall" style={styles.label}>GEO-VERIFICATION REQUIRED</ThemedText>
            <Button
              onPress={() => void fetchCurrentCoordinates(true)}
              loading={gettingLocation}
              style={{ marginBottom: Spacing.md }}
              variant="outline"
            >
              <Feather name="map-pin" size={16} color={Colors.primary.main} />
              <ThemedText style={{ color: theme.text, marginLeft: 8, fontWeight: "700", fontSize: 13 }}>
                SYNC TERMINAL GPS
              </ThemedText>
            </Button>
            <View style={styles.geoRow}>
              <View style={styles.geoInputWrap}>
                <TextInput
                  style={[styles.geoInput, { color: theme.text, backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
                  placeholder="LATITUDE"
                  value={latitude}
                  onChangeText={setLatitude}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.geoInputWrap}>
                <TextInput
                  style={[styles.geoInput, { color: theme.text, backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
                  placeholder="LONGITUDE"
                  value={longitude}
                  onChangeText={setLongitude}
                  keyboardType="numeric"
                />
              </View>
            </View>
          </Animated.View>
        )}

        {/* Manual verify button (only for manual mode or when camera scanned but not auto-submitted) */}
        {(inputMode === "manual" || token) && (
          <Button
            onPress={() => runScan(scanMode)}
            loading={loading}
            fullWidth
            style={styles.verifyBtn}
            variant="primary"
          >
            <Feather name="shield" size={18} color="#fff" />
            <ThemedText style={styles.verifyBtnText}>Verify {scanMode.toUpperCase()} ENTRY</ThemedText>
          </Button>
        )}

        {lastScanState === "SUCCESS" && (
          <Animated.View entering={FadeIn.duration(400)} style={styles.resultCard}>
            <LinearGradient
              colors={["#059669", "#10b981"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.resultGradient}
            >
              <View style={styles.resultHeader}>
                <Feather name="check-circle" size={24} color="#fff" />
                <ThemedText style={styles.resultTitle}>ACCESS GRANTED</ThemedText>
              </View>
              <View style={styles.divider} />
              <View style={styles.resultBody}>
                <ThemedText style={styles.resultField}>Reason: {scanResult?.gatePass?.reason || "General Leave"}</ThemedText>
                <ThemedText style={styles.resultField}>
                  Exp. Return: {scanResult?.gatePass?.expectedReturnTime ? new Date(scanResult.gatePass.expectedReturnTime).toLocaleTimeString() : "N/A"}
                </ThemedText>
              </View>
            </LinearGradient>
          </Animated.View>
        )}

        {lastScanState === "ERROR" && (
          <Animated.View entering={FadeIn.duration(400)} style={styles.resultCard}>
            <LinearGradient
              colors={["#dc2626", "#ef4444"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.resultGradient}
            >
              <View style={styles.resultHeader}>
                <Feather name="x-circle" size={24} color="#fff" />
                <ThemedText style={styles.resultTitle}>ACCESS DENIED</ThemedText>
              </View>
              <View style={styles.divider} />
              <ThemedText style={styles.errorText}>{errorMessage || "Security threat or invalid state transition detected."}</ThemedText>
            </LinearGradient>
          </Animated.View>
        )}

        {/* Re-scan button after result */}
        {lastScanState !== "IDLE" && inputMode === "camera" && (
          <Button
            onPress={() => {
              setLastScanState("IDLE");
              setToken("");
              lastScannedRef.current = "";
              scanCooldownRef.current = false;
              setCameraActive(true);
            }}
            style={{ marginTop: Spacing.lg }}
            variant="outline"
            fullWidth
          >
            <Feather name="refresh-cw" size={16} color={Colors.primary.main} />
            <ThemedText style={{ color: Colors.primary.main, fontWeight: "700", marginLeft: 8 }}>Scan Next Student</ThemedText>
          </Button>
        )}
      </ScrollView>

      <LoadingOverlay visible={loading} message="Authenticating..." />
    </ThemedView>
  );
}

const SCAN_FRAME_SIZE = width * 0.65;

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.lg, paddingBottom: 100 },
  header: { marginBottom: Spacing.xl },
  title: { fontWeight: '900', letterSpacing: -1, marginBottom: 4 },

  // Status Hub Styles (Unified)
  statusHub: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: BorderRadius.xl,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    ...Shadows.card
  },
  hubLeft: { flex: 1.2 },
  hubRight: { flex: 1, alignItems: 'flex-end' },
  hubDivider: { width: 1, height: '100%', backgroundColor: 'rgba(255,255,255,0.1)', marginHorizontal: 16 },
  hubDateWrap: { gap: 2 },
  hubTime: { fontSize: 22, fontWeight: '800', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', letterSpacing: 1 },
  hubDate: { fontWeight: '600', textTransform: 'uppercase', fontSize: 10 },
  hubStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  hubStatusText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },

  modeToggle: { flexDirection: 'row', borderRadius: 20, padding: 6, marginBottom: Spacing.md, ...Shadows.sm },
  modeBtn: { flex: 1, height: 48, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  modeBtnActive: { ...Shadows.md },
  modeText: { fontWeight: '800', fontSize: 11, letterSpacing: 0.5 },

  inputToggle: { flexDirection: 'row', borderRadius: 14, padding: 4, marginBottom: Spacing.lg, alignSelf: 'center', width: '60%', ...Shadows.sm },
  inputToggleBtn: { flex: 1, height: 34, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  inputToggleBtnActive: { ...Shadows.sm },
  inputToggleText: { fontWeight: '800', fontSize: 10, letterSpacing: 0.5 },

  scannerWrapper: { marginBottom: Spacing.xl, position: 'relative' },
  scannerCard: { borderRadius: 32, overflow: 'hidden', backgroundColor: '#000', ...Shadows.modal, borderWidth: 2, borderColor: 'rgba(255,255,255,0.1)' },
  scannerShadow: { position: 'absolute', bottom: -10, left: '10%', right: '10%', height: 20, backgroundColor: '#000', borderRadius: 20, opacity: 0.3, zIndex: -1 },

  cameraContainer: { position: 'relative', height: width * 0.85, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center' },
  scanFrame: { width: SCAN_FRAME_SIZE, height: SCAN_FRAME_SIZE, position: 'relative' },
  cornerTL: { position: 'absolute', top: 0, left: 0, width: 40, height: 40, borderTopWidth: 4, borderLeftWidth: 4, borderColor: Colors.primary.main, borderTopLeftRadius: 12 },
  cornerTR: { position: 'absolute', top: 0, right: 0, width: 40, height: 40, borderTopWidth: 4, borderRightWidth: 4, borderColor: Colors.primary.main, borderTopRightRadius: 12 },
  cornerBL: { position: 'absolute', bottom: 0, left: 0, width: 40, height: 40, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: Colors.primary.main, borderBottomLeftRadius: 12 },
  cornerBR: { position: 'absolute', bottom: 0, right: 0, width: 40, height: 40, borderBottomWidth: 4, borderRightWidth: 4, borderColor: Colors.primary.main, borderBottomRightRadius: 12 },
  cameraBadge: { position: 'absolute', bottom: 20, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.85)', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 25, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  cameraBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  cameraFallback: { height: 250, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },

  consoleCard: { padding: Spacing.xl, borderRadius: BorderRadius.xl, ...Shadows.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  tokenBox: { marginBottom: 0 },
  label: { fontWeight: '900', marginBottom: 12, marginLeft: 2, letterSpacing: 1, fontSize: 10, opacity: 0.6 },
  tokenInput: { borderRadius: BorderRadius.lg, padding: 16, minHeight: 120, textAlignVertical: 'top', fontSize: 13, borderStyle: 'solid', borderWidth: 1, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },

  geoRow: { flexDirection: 'row', gap: Spacing.sm },
  geoInputWrap: { flex: 1 },
  geoInput: { height: 52, borderRadius: BorderRadius.lg, paddingHorizontal: 16, fontSize: 14, fontWeight: '600', borderWidth: 1 },

  verifyBtn: { height: 60, borderRadius: 20, gap: 12, marginTop: Spacing.xl, ...Shadows.md },
  verifyBtnText: { color: '#fff', fontWeight: '900', fontSize: 15, letterSpacing: 1 },

  resultCard: { marginTop: Spacing.xl, borderRadius: 28, overflow: 'hidden', ...Shadows.modal },
  resultGradient: { padding: 24 },
  resultHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  resultTitle: { color: '#fff', fontWeight: '900', fontSize: 18, letterSpacing: 1.5 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.15)', marginBottom: 16 },
  resultBody: { gap: 8 },
  resultField: { color: '#fff', fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
  errorText: { color: '#fff', fontSize: 14, fontWeight: '700', opacity: 0.95, lineHeight: 20 },
});
