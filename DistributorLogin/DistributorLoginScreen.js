import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Image, Alert, Modal, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';

// Use centralized API base URL
const BASE_URL = API_BASE_URL;

export default function DistributorLoginScreen({ navigation }) {
  const backPressingRef = useRef(false);
  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const errorDisplayedRef = useRef(false);
  
  // Forgot password states
  const [forgotPasswordModalVisible, setForgotPasswordModalVisible] = useState(false);
  const [forgotPasswordStep, setForgotPasswordStep] = useState(1); // 1 = OTP verification, 2 = new password
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoadingForgotPassword, setIsLoadingForgotPassword] = useState(false);
  const otpInputRefs = useRef([]);
  const showErrorOnce = (message) => {
    if (errorDisplayedRef.current) return;
    errorDisplayedRef.current = true;
    Alert.alert('Login Error', message);
  };

  // Validate email or phone format
  const isValidEmailOrPhone = (identifier) => {
    if (!identifier || identifier.trim() === '') return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^[0-9]{10,11}$/;
    // Remove spaces and dashes for phone validation
    const cleanedPhone = identifier.replace(/[\s\-]/g, '');
    return emailRegex.test(identifier) || phoneRegex.test(cleanedPhone);
  };

  const handleLogin = async () => {
    // Prevent duplicate login attempts
    if (loading) return;
    
    // Validation: Check if fields are empty
    if (!emailOrPhone || !password) {
      Alert.alert('Missing Information', 'Please enter both username/email/phone and password.');
      return;
    }

    // Validation: Check email/phone format
    if (!isValidEmailOrPhone(emailOrPhone)) {
      Alert.alert('Invalid Input', 'Please enter a valid email address or phone number.');
      return;
    }

    // Validation: Check password length
    if (password.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);
    setError('');
    errorDisplayedRef.current = false;
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const url = `${BASE_URL}/distributor_login.php`;
      console.log('Distributor login URL:', url);
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        // Send flexible payload so backend can accept any of these keys
        body: JSON.stringify({
          email_or_phone: emailOrPhone,
          email: emailOrPhone,
          phone: emailOrPhone,
          username: emailOrPhone,
          password,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      console.log('Distributor login status:', response.status);
      const raw = await response.text();
      let result = null;
      try {
        result = raw ? JSON.parse(raw) : null;
      } catch (e) {
        // Show raw server response to help diagnose backend errors
        console.log('Distributor login raw response (non-JSON):', raw);
        throw new Error(`Invalid server response: ${raw?.slice(0, 140) || 'empty'}`);
      }
      if (!result) throw new Error('Empty response from server');
      if (!response.ok || !result.success) throw new Error(result?.message || `HTTP ${response.status}`);
      
      // Validate distributor data exists before proceeding
      if (result.success && result.distributor) {
        // Validate distributor object has required fields
        if (!result.distributor.distributor_id) {
          throw new Error('Invalid distributor data received. Please try again.');
        }

        // Clear password field for security
        setPassword('');
        
        // Navigate to dashboard
        navigation.replace('DistributorDB', { distributor: result.distributor });
      } else {
        showErrorOnce(result.message || 'Login failed. Invalid response from server.');
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        showErrorOnce('Request timed out. Please check your connection or server.');
      } else {
        showErrorOnce(e.message || 'Network error.');
      }
      // Clear password on error for security
      setPassword('');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    // Check if email is entered
    if (!emailOrPhone || !emailOrPhone.includes('@')) {
      Alert.alert("Error", "Please enter your email address first.");
      return;
    }

    // Set email and reset OTP digits
    setForgotPasswordEmail(emailOrPhone);
    setOtpDigits(['', '', '', '', '', '']);
    setForgotPasswordStep(1);
    setForgotPasswordModalVisible(true);
    
    // Automatically send OTP
    await handleSendOTP(emailOrPhone);
  };

  // Helper function to mask email (e.g., the*******@gmail.com)
  const maskEmail = (email) => {
    if (!email) return '';
    const [localPart, domain] = email.split('@');
    if (localPart.length <= 3) {
      return email.replace(/./g, '*');
    }
    const visiblePart = localPart.substring(0, 3);
    const maskedPart = '*'.repeat(localPart.length - 3);
    return `${visiblePart}${maskedPart}@${domain}`;
  };

  // Handle OTP digit input
  const handleOtpDigitChange = (index, value) => {
    // Only allow single digit
    const digit = value.replace(/[^0-9]/g, '').slice(0, 1);
    const newDigits = [...otpDigits];
    newDigits[index] = digit;
    setOtpDigits(newDigits);

    // Auto-focus next input if digit entered
    if (digit && index < 5 && otpInputRefs.current[index + 1]) {
      otpInputRefs.current[index + 1].focus();
    }

    // Auto-verify when all 6 digits are entered
    if (newDigits.every(d => d !== '') && index === 5) {
      const fullOtp = newDigits.join('');
      setTimeout(() => handleVerifyOTP(fullOtp), 300);
    }
  };

  // Handle backspace in OTP inputs
  const handleOtpKeyPress = (index, key) => {
    if (key === 'Backspace' && !otpDigits[index] && index > 0 && otpInputRefs.current[index - 1]) {
      otpInputRefs.current[index - 1].focus();
    }
  };

  const handleSendOTP = async (emailToUse = null) => {
    const emailAddress = emailToUse || forgotPasswordEmail || emailOrPhone;
    if (!emailAddress || !emailAddress.includes('@')) {
      return;
    }

    setIsLoadingForgotPassword(true);
    try {
      const response = await fetch(`${API_BASE_URL}/forgot_password_distributor.php`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ email: emailAddress }),
      });
      
      const rawText = await response.text();
      let result = null;
      
      try {
        result = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        console.error('Non-JSON response from server:', rawText?.slice(0, 200));
        Alert.alert("Error", `Server error: ${response.status}. Please check if the server is running correctly.`);
        setForgotPasswordModalVisible(false);
        return;
      }
      
      if (!result) {
        Alert.alert("Error", "Empty response from server.");
        setForgotPasswordModalVisible(false);
        return;
      }
      
      if (result.success) {
        setForgotPasswordEmail(emailAddress);
        // Don't show alert, just silently send
      } else {
        Alert.alert("Error", result.error || result.message || "Failed to send OTP code.");
        setForgotPasswordModalVisible(false);
      }
    } catch (error) {
      console.error('Send OTP error:', error);
      Alert.alert("Network Error", error.message || "Unable to connect to the server.");
      setForgotPasswordModalVisible(false);
    } finally {
      setIsLoadingForgotPassword(false);
    }
  };

  const handleVerifyOTP = async (otpToVerify = null) => {
    const otpCodeToVerify = otpToVerify || otpDigits.join('');
    if (!otpCodeToVerify || otpCodeToVerify.length !== 6) {
      Alert.alert("Error", "Please enter a valid 6-digit OTP code.");
      return;
    }

    setIsLoadingForgotPassword(true);
    try {
      const response = await fetch(`${API_BASE_URL}/verify_otp_distributor.php`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ 
          email: forgotPasswordEmail,
          otp_code: otpCodeToVerify 
        }),
      });
      
      const rawText = await response.text();
      let result = null;
      
      try {
        result = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        console.error('Non-JSON response from server:', rawText?.slice(0, 200));
        Alert.alert("Error", `Server error: ${response.status}.`);
        return;
      }
      
      if (!result) {
        Alert.alert("Error", "Empty response from server.");
        return;
      }
      
      if (result.success) {
        setForgotPasswordStep(2);
        // Don't show alert, just proceed to password reset
      } else {
        Alert.alert("Error", result.error || "Invalid OTP code. Please try again.");
        setOtpDigits(['', '', '', '', '', '']);
        if (otpInputRefs.current[0]) {
          otpInputRefs.current[0].focus();
        }
      }
    } catch (error) {
      console.error('Verify OTP error:', error);
      Alert.alert("Network Error", error.message || "Unable to connect to the server.");
    } finally {
      setIsLoadingForgotPassword(false);
    }
  };

  const handleResetPassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      Alert.alert("Error", "Password must be at least 6 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert("Error", "Passwords do not match. Please try again.");
      return;
    }

    const otpCodeToUse = otpDigits.join('');
    setIsLoadingForgotPassword(true);
    try {
      const response = await fetch(`${API_BASE_URL}/reset_password_distributor.php`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ 
          email: forgotPasswordEmail,
          otp_code: otpCodeToUse,
          new_password: newPassword
        }),
      });
      
      const rawText = await response.text();
      let result = null;
      
      try {
        result = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        console.error('Non-JSON response from server:', rawText?.slice(0, 200));
        Alert.alert("Error", `Server error: ${response.status}.`);
        return;
      }
      
      if (!result) {
        Alert.alert("Error", "Empty response from server.");
        return;
      }
      
      if (result.success) {
        Alert.alert("Success", result.message || "Password has been reset successfully. You can now login with your new password.");
        closeForgotPasswordModal();
      } else {
        Alert.alert("Error", result.error || "Failed to reset password. Please try again.");
      }
    } catch (error) {
      console.error('Reset password error:', error);
      Alert.alert("Network Error", error.message || "Unable to connect to the server.");
    } finally {
      setIsLoadingForgotPassword(false);
    }
  };

  const closeForgotPasswordModal = () => {
    setForgotPasswordModalVisible(false);
    setForgotPasswordStep(1);
    setForgotPasswordEmail('');
    setOtpDigits(['', '', '', '', '', '']);
    setNewPassword('');
    setConfirmPassword('');
  };

  // Focus first OTP input when modal opens
  useEffect(() => {
    if (forgotPasswordModalVisible && forgotPasswordStep === 1 && otpInputRefs.current[0]) {
      // Small delay to ensure modal is fully rendered
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 300);
    }
  }, [forgotPasswordModalVisible, forgotPasswordStep]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1A5276" />
        </TouchableOpacity>
      </View>
      <View style={styles.card}>
        <View style={styles.logoCircle}>
          <Image source={require('../assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.title}>Distributor Login</Text>
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Username or Email</Text>
          <TextInput
            style={styles.input}
            placeholder="Username or Email *"
            placeholderTextColor="#aaa"
            value={emailOrPhone}
            onChangeText={setEmailOrPhone}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Password</Text>
          <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center' }}>
            <TextInput
              style={[styles.input, { flex: 1, paddingRight: 40 }]}
              placeholder="Password *"
              placeholderTextColor="#aaa"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: 16, height: '100%', justifyContent: 'center', alignItems: 'center' }}>
              <Ionicons name={showPassword ? 'eye' : 'eye-off'} size={22} color="#1A5276" />
            </TouchableOpacity>
          </View>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
          <Text style={styles.buttonText}>{loading ? 'Logging in...' : 'Login'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleForgotPassword}>
          <Text style={styles.forgotPasswordText}>Forget Password</Text>
        </TouchableOpacity>
        <View style={styles.signUpContainer}>
          <Text style={styles.signUpText}>Don't have an account? </Text>
          <TouchableOpacity onPress={() => navigation.navigate('DistributorSignup')}>
            <Text style={styles.signUpLink}>Sign Up</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Forgot Password Modal */}
      <Modal
        visible={forgotPasswordModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={closeForgotPasswordModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Verify Your Account</Text>
              <TouchableOpacity onPress={closeForgotPasswordModal}>
                <Ionicons name="close" size={28} color="#1A5276" />
              </TouchableOpacity>
            </View>

            {forgotPasswordStep === 1 && (
              <View style={styles.modalBody}>
                <Text style={styles.modalDescription}>
                  We emailed you a six digit OTP on your email {maskEmail(forgotPasswordEmail)}
                </Text>
                <Text style={styles.modalSubDescription}>
                  Enter the code to continue.
                </Text>
                
                {/* 6 Individual OTP Input Fields */}
                <View style={styles.otpContainer}>
                  {[0, 1, 2, 3, 4, 5].map((index) => (
                    <TextInput
                      key={index}
                      ref={(ref) => (otpInputRefs.current[index] = ref)}
                      style={[
                        styles.otpInput,
                        otpDigits[index] ? styles.otpInputFilled : null
                      ]}
                      value={otpDigits[index]}
                      onChangeText={(value) => handleOtpDigitChange(index, value)}
                      onKeyPress={({ nativeEvent }) => handleOtpKeyPress(index, nativeEvent.key)}
                      keyboardType="number-pad"
                      maxLength={1}
                      selectTextOnFocus
                      textAlign="center"
                      fontSize={24}
                      fontWeight="bold"
                      editable={!isLoadingForgotPassword}
                    />
                  ))}
                </View>

                {/* Security Icon */}
                <View style={styles.securityIconContainer}>
                  <Ionicons name="shield-checkmark" size={48} color="#3578C9" />
                </View>

                {isLoadingForgotPassword && (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color="#3578C9" />
                    <Text style={styles.loadingText}>Verifying...</Text>
                  </View>
                )}

                <TouchableOpacity 
                  style={styles.resendButton}
                  onPress={() => handleSendOTP(forgotPasswordEmail)}
                  disabled={isLoadingForgotPassword}
                >
                  <Text style={styles.resendButtonText}>Resend OTP</Text>
                </TouchableOpacity>
              </View>
            )}

            {forgotPasswordStep === 2 && (
              <View style={styles.modalBody}>
                <Text style={styles.modalDescription}>
                  Enter your new password
                </Text>
                <View style={styles.inputContainer}>
                  <Text style={styles.modalLabel}>New Password</Text>
                  <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center' }}>
                    <TextInput
                      style={[styles.modalInput, { flex: 1, paddingRight: 40 }]}
                      placeholder="Enter new password"
                      placeholderTextColor="#aaa"
                      value={newPassword}
                      onChangeText={setNewPassword}
                      secureTextEntry={!showNewPassword}
                    />
                    <TouchableOpacity 
                      onPress={() => setShowNewPassword(!showNewPassword)} 
                      style={{ position: 'absolute', right: 16, height: '100%', justifyContent: 'center', alignItems: 'center' }}
                    >
                      <Ionicons name={showNewPassword ? 'eye' : 'eye-off'} size={22} color="#1A5276" />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.inputContainer}>
                  <Text style={styles.modalLabel}>Confirm Password</Text>
                  <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center' }}>
                    <TextInput
                      style={[styles.modalInput, { flex: 1, paddingRight: 40 }]}
                      placeholder="Confirm new password"
                      placeholderTextColor="#aaa"
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showConfirmPassword}
                    />
                    <TouchableOpacity 
                      onPress={() => setShowConfirmPassword(!showConfirmPassword)} 
                      style={{ position: 'absolute', right: 16, height: '100%', justifyContent: 'center', alignItems: 'center' }}
                    >
                      <Ionicons name={showConfirmPassword ? 'eye' : 'eye-off'} size={22} color="#1A5276" />
                    </TouchableOpacity>
                  </View>
                </View>
                <TouchableOpacity 
                  style={styles.modalButton} 
                  onPress={handleResetPassword}
                  disabled={isLoadingForgotPassword || !newPassword || !confirmPassword}
                >
                  {isLoadingForgotPassword ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.modalButtonText}>Reset Password</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity onPress={() => {
                  setForgotPasswordStep(1);
                  setOtpDigits(['', '', '', '', '', '']);
                }} style={styles.backButtonModal}>
                  <Text style={styles.backButtonText}>Back to OTP</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E0F7FA',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  headerRow: {
    position: 'absolute',
    top: 40,
    left: 16,
  },
  backButton: {
    padding: 6,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#50BFE6',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  logoCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  logo: {
    width: 80,
    height: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 32,
    color: '#fff',
    textAlign: 'center',
  },
  inputContainer: {
    width: '100%',
    marginBottom: 20,
  },
  label: {
    fontSize: 16,
    color: '#fff',
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 16,
    color: '#222',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  button: {
    width: '100%',
    backgroundColor: '#1A5276',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.3,
  },
  error: {
    color: '#ffebee',
    marginBottom: 10,
    textAlign: 'center',
    fontSize: 14,
    backgroundColor: 'rgba(255, 0, 0, 0.2)',
    padding: 8,
    borderRadius: 8,
    width: '100%',
  },
  signUpContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  signUpText: {
    color: '#fff',
    fontSize: 15,
  },
  signUpLink: {
    color: '#1A5276',
    fontSize: 15,
    fontWeight: 'bold',
  },
  forgotPasswordText: {
    color: '#fff',
    fontSize: 15,
    marginBottom: 16,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 32,
    maxWidth: '90%',
    maxHeight: '80%',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    alignItems: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#000',
    flex: 1,
    textAlign: 'center',
  },
  modalBody: {
    width: '100%',
    alignItems: 'center',
  },
  modalDescription: {
    fontSize: 15,
    color: '#000',
    marginBottom: 8,
    textAlign: 'center',
    lineHeight: 22,
  },
  modalSubDescription: {
    fontSize: 15,
    color: '#000',
    marginBottom: 32,
    textAlign: 'center',
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 32,
    paddingHorizontal: 8,
  },
  otpInput: {
    width: 48,
    height: 56,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#50BFE6',
    backgroundColor: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#333',
  },
  otpInputFilled: {
    borderColor: '#3578C9',
    borderWidth: 2,
  },
  securityIconContainer: {
    marginBottom: 24,
    alignItems: 'center',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  loadingText: {
    marginLeft: 8,
    color: '#3578C9',
    fontSize: 14,
  },
  resendButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  resendButtonText: {
    color: '#3578C9',
    fontSize: 15,
    fontWeight: '500',
  },
  modalLabel: {
    fontSize: 16,
    color: '#1A5276',
    marginBottom: 8,
    fontWeight: '500',
  },
  modalInput: {
    width: '100%',
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 16,
    color: '#222',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  modalButton: {
    width: '100%',
    backgroundColor: '#1A5276',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 12,
  },
  modalButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  backButtonModal: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  backButtonText: {
    color: '#1A5276',
    fontSize: 15,
    fontWeight: '500',
  },
}); 