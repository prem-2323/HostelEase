import React, { useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { ThemedText } from "@/components/ThemedText";
import { Button } from "@/components/Button";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { FloatingBackground } from "@/components/FloatingBackground";
import { useAuth } from "@/contexts/AuthContext";
import { Colors, BorderRadius, Spacing } from "@/constants/theme";
import { apiRequest } from "@/lib/query-client";

type AuthMode = "login" | "register" | "setup";
type UserRole = "student" | "admin" | "gatekeeper";
type InstitutionType = "school" | "college" | "university" | "hostel" | "other";

const ROLES: { value: UserRole; label: string; icon: string }[] = [
  { value: "student", label: "Student", icon: "user" },
  { value: "admin", label: "Admin", icon: "shield" },
  { value: "gatekeeper", label: "Gatekeeper", icon: "key" },
];

const INSTITUTION_TYPES: { value: InstitutionType; label: string }[] = [
  { value: "school", label: "School" },
  { value: "college", label: "College" },
  { value: "university", label: "University" },
  { value: "hostel", label: "Hostel" },
  { value: "other", label: "Other" },
];

// These public credentials belong only to the isolated CampusEase demo tenant.
const DEMO_INSTITUTION_CODE = "CAMPUSDEMO";
const DEMO_PASSWORD = "CampusDemo2026!";
const DEMO_ACCOUNT_IDS: Record<UserRole, string> = {
  student: "DEMO-STUDENT",
  admin: "DEMO-ADMIN",
  gatekeeper: "DEMO-GATEKEEPER",
};

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  icon,
  secureTextEntry,
  autoCapitalize = "sentences",
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  icon: string;
  secureTextEntry?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  keyboardType?: "default" | "email-address" | "phone-pad" | "number-pad";
}) {
  return (
    <View style={styles.field}>
      <ThemedText type="caption" style={styles.fieldLabel}>{label}</ThemedText>
      <View style={styles.inputShell}>
        <Feather name={icon as any} size={18} color="#718096" style={styles.fieldIcon} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#9AA5B1"
          secureTextEntry={secureTextEntry}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          style={styles.input}
        />
      </View>
    </View>
  );
}

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const { login, register, createInstitution } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [role, setRole] = useState<UserRole>("student");
  const [institutionCode, setInstitutionCode] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [institutionType, setInstitutionType] = useState<InstitutionType>("college");
  const [institutionAddress, setInstitutionAddress] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [name, setName] = useState("");
  const [registerId, setRegisterId] = useState("");
  const [phone, setPhone] = useState("");
  const [hostelBlock, setHostelBlock] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [gateNumber, setGateNumber] = useState("");
  const [gateCode, setGateCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [showForgot, setShowForgot] = useState(false);
  const [forgotStep, setForgotStep] = useState<"verify" | "reset">("verify");
  const [forgotRole, setForgotRole] = useState<UserRole>("student");
  const [forgotCode, setForgotCode] = useState("");
  const [forgotId, setForgotId] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [forgotError, setForgotError] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  const clearError = () => setError("");

  const handleDemoSignIn = async () => {
    const demoRegisterId = DEMO_ACCOUNT_IDS[role];
    setError("");
    setInstitutionCode(DEMO_INSTITUTION_CODE);
    setRegisterId(demoRegisterId);
    setPassword(DEMO_PASSWORD);
    setLoading(true);
    try {
      const result = await login(
        demoRegisterId,
        DEMO_PASSWORD,
        role,
        DEMO_INSTITUTION_CODE
      );
      if (!result.success) setError(result.error || "Demo sign in failed.");
    } finally {
      setLoading(false);
    }
  };

  const openInstitutionSetup = () => {
    setRole("admin");
    setMode("setup");
    clearError();
  };

  const handleSubmit = async () => {
    clearError();
    if (mode === "register" && role === "admin") {
      openInstitutionSetup();
      return;
    }

    if (mode === "setup") {
      if (!institutionName.trim() || !name.trim() || !registerId.trim()) {
        setError("Enter the institution name and first administrator details.");
        return;
      }
      if (password.length < 8) {
        setError("Use a password with at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }

      setLoading(true);
      try {
        const result = await createInstitution({
          name: institutionName.trim(),
          type: institutionType,
          address: institutionAddress.trim() || undefined,
          contactEmail: contactEmail.trim() || undefined,
          adminName: name.trim(),
          adminRegisterId: registerId.trim(),
          adminPassword: password,
          adminPhone: phone.trim() || undefined,
        });
        if (!result.success) {
          setError(result.error || "Institution setup failed.");
        } else {
          Alert.alert(
            "Institution created",
            "Join code: " + result.institutionCode +
              "\nGate staff invite: " + result.gatekeeperInviteCode +
              "\n\nShare the join code with students. Give the staff invite only to gatekeepers."
          );
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!institutionCode.trim()) {
      setError("Enter your institution code.");
      return;
    }
    if (!registerId.trim() || !password) {
      setError("Enter your account ID and password.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const result = await login(
          registerId.trim(),
          password,
          role,
          institutionCode.trim().toUpperCase()
        );
        if (!result.success) setError(result.error || "Sign in failed.");
        return;
      }

      if (!name.trim()) {
        setError("Enter your full name.");
        return;
      }
      if (password.length < 8) {
        setError("Use a password with at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
      if (role === "gatekeeper" && !gateNumber.trim()) {
        setError("Enter your assigned gate number.");
        return;
      }
      if (role === "gatekeeper" && !gateCode.trim()) {
        setError("Ask your administrator for the gate staff invite code.");
        return;
      }

      const result = await register({
        institutionCode: institutionCode.trim().toUpperCase(),
        registerId: registerId.trim(),
        password,
        name: name.trim(),
        phone: phone.trim() || undefined,
        role,
        roomNumber: role === "student" ? roomNumber.trim() || undefined : undefined,
        hostelBlock:
          role === "student" ? hostelBlock.trim() || undefined : undefined,
        gateNumber: role === "gatekeeper" ? Number(gateNumber) : undefined,
        gateCode: role === "gatekeeper" ? gateCode.trim() : undefined,
      });
      if (!result.success) setError(result.error || "Account creation failed.");
    } finally {
      setLoading(false);
    }
  };

  const openForgot = () => {
    setForgotCode(institutionCode.trim());
    setForgotId(registerId.trim());
    setForgotRole(role);
    setForgotError("");
    setForgotStep("verify");
    setShowForgot(true);
  };

  const verifyForgotAccount = async () => {
    setForgotError("");
    if (!forgotCode.trim() || !forgotId.trim()) {
      setForgotError("Enter your institution code and account ID.");
      return;
    }
    setForgotLoading(true);
    try {
      const response = await apiRequest("POST", "/auth/forgot-password/verify", {
        institutionCode: forgotCode.trim().toUpperCase(),
        registerId: forgotId.trim(),
        role: forgotRole,
      });
      const data = await response.json();
      if (!response.ok) {
        setForgotError(data.error || "Account verification failed.");
      } else {
        setResetToken(data.resetToken);
        setForgotStep("reset");
      }
    } catch {
      setForgotError("Could not reach the server. Try again.");
    } finally {
      setForgotLoading(false);
    }
  };

  const resetForgotPassword = async () => {
    setForgotError("");
    if (newPassword.length < 8) {
      setForgotError("Use a password with at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setForgotError("Passwords do not match.");
      return;
    }
    setForgotLoading(true);
    try {
      const response = await apiRequest("POST", "/auth/forgot-password/reset", {
        resetToken,
        newPassword,
      });
      const data = await response.json();
      if (!response.ok) {
        setForgotError(data.error || "Password reset failed.");
      } else {
        setShowForgot(false);
        Alert.alert("Password updated", "Sign in with your new password.");
      }
    } catch {
      setForgotError("Could not reach the server. Try again.");
    } finally {
      setForgotLoading(false);
    }
  };

  const isSetup = mode === "setup";
  const isAdminJoin = mode === "register" && role === "admin";

  return (
    <LinearGradient
      colors={["#102A43", "#164E63", "#155E75"]}
      style={styles.root}
    >
      <FloatingBackground primaryColor="#FFFFFF" secondaryColor="#93C5FD" />
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + Spacing.xl, paddingBottom: insets.bottom + Spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <View style={styles.brandIcon}>
            <Feather name="layers" size={28} color="#0F766E" />
          </View>
          <ThemedText type="h1" style={styles.brandTitle}>HostelEase</ThemedText>
          <ThemedText type="body" style={styles.brandTagline}>
            Campus operations, made simple.
          </ThemedText>
        </View>

        <View style={styles.card}>
          {!isSetup && !isAdminJoin && (
            <View style={styles.rolePicker}>
              {ROLES.map((item) => (
                <Pressable
                  key={item.value}
                  onPress={() => {
                    setRole(item.value);
                    clearError();
                  }}
                  style={[
                    styles.roleOption,
                    role === item.value && styles.roleOptionActive,
                  ]}
                >
                  <Feather
                    name={item.icon as any}
                    size={16}
                    color={role === item.value ? "#FFFFFF" : "#52606D"}
                  />
                  <ThemedText
                    type="caption"
                    style={[
                      styles.roleLabel,
                      role === item.value && styles.roleLabelActive,
                    ]}
                  >
                    {item.label}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          )}

          <ThemedText type="h2" style={styles.formTitle}>
            {isSetup
              ? "Set up your institution"
              : isAdminJoin
                ? "Administrator account"
                : mode === "login"
                  ? "Welcome back"
                  : "Join your institution"}
          </ThemedText>
          <ThemedText type="bodySmall" secondary style={styles.formSubtitle}>
            {isSetup
              ? "Create a workspace for your school, college, university, or hostel."
              : isAdminJoin
                ? "The first administrator creates the institution workspace."
                : mode === "login"
                  ? "Sign in to your institution workspace."
                  : "Use the join code shared by your institution administrator."}
          </ThemedText>

          {isAdminJoin ? (
            <View style={styles.adminNote}>
              <Feather name="info" size={19} color="#0F766E" />
              <ThemedText type="bodySmall" style={styles.adminNoteText}>
                Administrator accounts are created when an institution is set up.
              </ThemedText>
              <Button
                onPress={openInstitutionSetup}
                fullWidth
                style={styles.submitButton}
              >
                Register your institution
              </Button>
            </View>
          ) : (
            <>
              {isSetup ? (
                <>
                  <FormField
                    label="Institution name"
                    value={institutionName}
                    onChangeText={setInstitutionName}
                    placeholder="e.g. Sunrise Public School"
                    icon="home"
                  />
                  <ThemedText type="caption" style={styles.fieldLabel}>Institution type</ThemedText>
                  <View style={styles.typePicker}>
                    {INSTITUTION_TYPES.map((item) => (
                      <Pressable
                        key={item.value}
                        onPress={() => setInstitutionType(item.value)}
                        style={[
                          styles.typeChip,
                          institutionType === item.value && styles.typeChipActive,
                        ]}
                      >
                        <ThemedText
                          type="caption"
                          style={[
                            styles.typeChipText,
                            institutionType === item.value && styles.typeChipTextActive,
                          ]}
                        >
                          {item.label}
                        </ThemedText>
                      </Pressable>
                    ))}
                  </View>
                  <FormField
                    label="Location (optional)"
                    value={institutionAddress}
                    onChangeText={setInstitutionAddress}
                    placeholder="City or campus address"
                    icon="map-pin"
                  />
                  <FormField
                    label="Contact email (optional)"
                    value={contactEmail}
                    onChangeText={setContactEmail}
                    placeholder="office@example.edu"
                    icon="mail"
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  <FormField
                    label="Administrator name"
                    value={name}
                    onChangeText={setName}
                    placeholder="Your full name"
                    icon="user"
                  />
                  <FormField
                    label="Administrator ID"
                    value={registerId}
                    onChangeText={setRegisterId}
                    placeholder="Staff ID"
                    icon="hash"
                    autoCapitalize="none"
                  />
                  <FormField
                    label="Phone (optional)"
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="Phone number"
                    icon="phone"
                    keyboardType="phone-pad"
                  />
                </>
              ) : (
                <>
                  <FormField
                    label="Institution code"
                    value={institutionCode}
                    onChangeText={(value) => {
                      setInstitutionCode(value.toUpperCase());
                      clearError();
                    }}
                    placeholder="Provided by your institution"
                    icon="grid"
                    autoCapitalize="characters"
                  />
                  {mode === "register" && (
                    <FormField
                      label="Full name"
                      value={name}
                      onChangeText={setName}
                      placeholder="Your full name"
                      icon="user"
                    />
                  )}
                  <FormField
                    label={role === "student" ? "Student ID" : role === "gatekeeper" ? "Gatekeeper ID" : "Staff ID"}
                    value={registerId}
                    onChangeText={setRegisterId}
                    placeholder={role === "student" ? "Register number" : "Account ID"}
                    icon="hash"
                    autoCapitalize="none"
                  />
                  {mode === "register" && (
                    <>
                      <FormField
                        label="Phone (optional)"
                        value={phone}
                        onChangeText={setPhone}
                        placeholder="Phone number"
                        icon="phone"
                        keyboardType="phone-pad"
                      />
                      {role === "student" && (
                        <>
                          <FormField
                            label="Campus or hostel block (optional)"
                            value={hostelBlock}
                            onChangeText={setHostelBlock}
                            placeholder="Main Campus"
                            icon="map-pin"
                          />
                          <FormField
                            label="Room number (optional)"
                            value={roomNumber}
                            onChangeText={setRoomNumber}
                            placeholder="Room number"
                            icon="home"
                            autoCapitalize="none"
                          />
                        </>
                      )}
                      {role === "gatekeeper" && (
                        <>
                          <FormField
                            label="Assigned gate number"
                            value={gateNumber}
                            onChangeText={setGateNumber}
                            placeholder="1 to 11"
                            icon="grid"
                            keyboardType="number-pad"
                          />
                          <FormField
                            label="Gate staff invite code"
                            value={gateCode}
                            onChangeText={setGateCode}
                            placeholder="Ask your administrator"
                            icon="key"
                            autoCapitalize="characters"
                          />
                        </>
                      )}
                    </>
                  )}
                </>
              )}

              <FormField
                label={isSetup ? "Administrator password" : "Password"}
                value={password}
                onChangeText={setPassword}
                placeholder="At least 8 characters"
                icon="lock"
                secureTextEntry
                autoCapitalize="none"
              />
              {(mode === "register" || isSetup) && (
                <FormField
                  label="Confirm password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Enter password again"
                  icon="lock"
                  secureTextEntry
                  autoCapitalize="none"
                />
              )}

              {mode === "login" && (
                <Pressable onPress={openForgot} style={styles.forgotLink}>
                  <ThemedText type="caption" style={styles.linkText}>Forgot password?</ThemedText>
                </Pressable>
              )}
              {error ? (
                <View style={styles.errorBox}>
                  <Feather name="alert-circle" size={17} color="#B42318" />
                  <ThemedText type="caption" style={styles.errorText}>{error}</ThemedText>
                </View>
              ) : null}

              <Button onPress={handleSubmit} loading={loading} fullWidth style={styles.submitButton}>
                {isSetup
                  ? "Create institution and admin account"
                  : mode === "login"
                    ? "Sign in"
                    : "Create account"}
              </Button>
              {mode === "login" && (
                <View style={styles.demoSignIn}>
                  <ThemedText type="caption" secondary>
                    Explore the sample workspace with demo data.
                  </ThemedText>
                  <Button
                    onPress={handleDemoSignIn}
                    loading={loading}
                    fullWidth
                    variant="outline"
                    accessibilityLabel={`Automatically sign in to the demo as ${role}`}
                    style={styles.demoButton}
                  >
                    <Feather name="play-circle" size={17} color="#0F766E" />
                    {`  Try demo as ${ROLES.find((item) => item.value === role)?.label || "Student"}`}
                  </Button>
                </View>
              )}
            </>
          )}

          {!isAdminJoin && (
            <View style={styles.modeSwitcher}>
              <ThemedText type="bodySmall" secondary>
                {isSetup
                  ? "Already have an account?"
                  : mode === "login"
                    ? "New to your institution?"
                    : "Already have an account?"}
              </ThemedText>
              <Pressable
                onPress={() => {
                  setMode(isSetup ? "login" : mode === "login" ? "register" : "login");
                  setRole("student");
                  clearError();
                }}
              >
                <ThemedText type="bodySmall" style={styles.linkText}>
                  {isSetup || mode === "register" ? "Sign in" : "Join"}
                </ThemedText>
              </Pressable>
            </View>
          )}
          {!isSetup && !isAdminJoin && mode !== "login" && (
            <Pressable onPress={openInstitutionSetup} style={styles.setupLink}>
              <ThemedText type="caption" style={styles.linkText}>
                Admin? Register your institution
              </ThemedText>
            </Pressable>
          )}
        </View>

        <View style={styles.footer}>
          <ThemedText type="caption" style={styles.footerText}>
            One secure workspace for students, administrators, and campus staff.
          </ThemedText>
        </View>
      </KeyboardAwareScrollViewCompat>

      <Modal
        visible={showForgot}
        transparent
        animationType="fade"
        onRequestClose={() => setShowForgot(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <ThemedText type="h3">
                  {forgotStep === "verify" ? "Reset your password" : "Choose a new password"}
                </ThemedText>
                <ThemedText type="caption" secondary>
                  {forgotStep === "verify"
                    ? "Verify your account in your institution."
                    : "Use at least 8 characters."}
                </ThemedText>
              </View>
              <Pressable onPress={() => setShowForgot(false)} accessibilityLabel="Close">
                <Feather name="x" size={22} color="#52606D" />
              </Pressable>
            </View>
            {forgotStep === "verify" ? (
              <>
                <FormField
                  label="Institution code"
                  value={forgotCode}
                  onChangeText={setForgotCode}
                  placeholder="Institution code"
                  icon="grid"
                  autoCapitalize="characters"
                />
                <FormField
                  label="Account ID"
                  value={forgotId}
                  onChangeText={setForgotId}
                  placeholder="Student or staff ID"
                  icon="hash"
                  autoCapitalize="none"
                />
                <View style={styles.forgotRoleRow}>
                  {ROLES.map((item) => (
                    <Pressable
                      key={item.value}
                      onPress={() => setForgotRole(item.value)}
                      style={[
                        styles.forgotRole,
                        forgotRole === item.value && styles.forgotRoleActive,
                      ]}
                    >
                      <ThemedText
                        type="caption"
                        style={[
                          styles.forgotRoleText,
                          forgotRole === item.value && styles.forgotRoleTextActive,
                        ]}
                      >
                        {item.label}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <>
                <FormField
                  label="New password"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="At least 8 characters"
                  icon="lock"
                  secureTextEntry
                  autoCapitalize="none"
                />
                <FormField
                  label="Confirm new password"
                  value={confirmNewPassword}
                  onChangeText={setConfirmNewPassword}
                  placeholder="Enter password again"
                  icon="lock"
                  secureTextEntry
                  autoCapitalize="none"
                />
              </>
            )}
            {forgotError ? (
              <View style={styles.errorBox}>
                <Feather name="alert-circle" size={17} color="#B42318" />
                <ThemedText type="caption" style={styles.errorText}>{forgotError}</ThemedText>
              </View>
            ) : null}
            <Button
              onPress={forgotStep === "verify" ? verifyForgotAccount : resetForgotPassword}
              loading={forgotLoading}
              fullWidth
              style={styles.submitButton}
            >
              {forgotStep === "verify" ? "Verify account" : "Update password"}
            </Button>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
  },
  brand: { alignItems: "center", marginBottom: Spacing.xl },
  brandIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    marginBottom: Spacing.sm,
  },
  brandTitle: { color: "#FFFFFF", fontWeight: "800" },
  brandTagline: { color: "rgba(255,255,255,0.82)", marginTop: 4 },
  card: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: Spacing.xl,
    shadowColor: "#061A2C",
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
    elevation: 8,
  },
  rolePicker: {
    flexDirection: "row",
    backgroundColor: "#F1F5F8",
    padding: 5,
    borderRadius: 15,
    marginBottom: Spacing.xl,
  },
  roleOption: {
    flex: 1,
    minHeight: 42,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  roleOptionActive: { backgroundColor: "#0F766E" },
  roleLabel: { color: "#52606D", fontWeight: "600" },
  roleLabelActive: { color: "#FFFFFF" },
  formTitle: { color: "#102A43", marginBottom: 4 },
  formSubtitle: { marginBottom: Spacing.lg, lineHeight: 20 },
  field: { marginBottom: Spacing.md },
  fieldLabel: { color: "#52606D", fontWeight: "700", marginBottom: 6 },
  inputShell: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#D9E2EC",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
  },
  fieldIcon: { marginRight: 10 },
  input: {
    flex: 1,
    minWidth: 0,
    color: "#102A43",
    fontSize: 15,
    paddingVertical: 12,
    outlineStyle: "none",
  } as any,
  typePicker: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.md,
  },
  typeChip: {
    borderWidth: 1,
    borderColor: "#D9E2EC",
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
  },
  typeChipActive: { borderColor: "#0F766E", backgroundColor: "#E6FFFA" },
  typeChipText: { color: "#52606D", fontWeight: "600" },
  typeChipTextActive: { color: "#0F766E" },
  adminNote: {
    gap: Spacing.md,
    backgroundColor: "#F0FDFA",
    borderRadius: 16,
    padding: Spacing.lg,
    marginTop: Spacing.sm,
  },
  adminNoteText: { color: "#334E68", lineHeight: 21 },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 12,
    backgroundColor: "#FEF3F2",
    padding: 12,
    marginTop: Spacing.xs,
  },
  errorText: { flex: 1, color: "#B42318", lineHeight: 19 },
  submitButton: { marginTop: Spacing.md, borderRadius: 13 },
  demoSignIn: { marginTop: Spacing.lg, gap: Spacing.xs },
  demoButton: { borderRadius: 13, borderColor: "#0F766E" },
  forgotLink: { alignSelf: "flex-end", paddingVertical: Spacing.xs },
  modeSwitcher: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: Spacing.lg,
  },
  linkText: { color: "#0F766E", fontWeight: "700" },
  setupLink: { alignSelf: "center", paddingTop: Spacing.md },
  footer: {
    maxWidth: 420,
    alignItems: "center",
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
  },
  footerText: { color: "rgba(255,255,255,0.76)", textAlign: "center", lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(7, 24, 39, 0.58)",
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.lg,
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: Spacing.xl,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  forgotRoleRow: { flexDirection: "row", gap: 8, marginBottom: Spacing.md },
  forgotRole: {
    flex: 1,
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: "#F1F5F8",
    paddingVertical: 10,
  },
  forgotRoleActive: { backgroundColor: "#0F766E" },
  forgotRoleText: { color: "#52606D", fontWeight: "600" },
  forgotRoleTextActive: { color: "#FFFFFF" },
});
