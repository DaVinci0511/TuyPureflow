import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, Image, useWindowDimensions, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';

export default function ConsumerLogin({ navigation, setUser }) {
  const { width } = useWindowDimensions();
  const CARD_WIDTH = width > 400 ? 360 : width - 32;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  // Forgot password modal states
  const [forgotPasswordModalVisible, setForgotPasswordModalVisible] = useState(false);
  const [forgotPasswordStep, setForgotPasswordStep] = useState(1); // 1: OTP verification, 2: new password
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']); // 6 individual OTP digit inputs
  const otpInputRefs = useRef([]);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoadingForgotPassword, setIsLoadingForgotPassword] = useState(false);

  // Validate email format
  const isValidEmail = (emailStr) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^[0-9]{10,11}$/;
    // Remove spaces and dashes for phone validation
    const cleanedPhone = emailStr.replace(/[\s\-]/g, '');
    return emailRegex.test(emailStr) || phoneRegex.test(cleanedPhone);
  };

  const handleLogin = async () => {
    // Prevent duplicate login attempts
    if (isSubmitting) {
      return;
    }

    // Validation: Check if fields are empty
    if (!email || !password) {
      Alert.alert('Missing Information', 'Please enter both email/phone and password.');
      return;
    }

    // Validation: Check email/phone format
    if (!isValidEmail(email)) {
      Alert.alert('Invalid Input', 'Please enter a valid email address or phone number.');
      return;
    }

    // Validation: Check password length
    if (password.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters long.');
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_BASE_URL}/consumer_login.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          email: email,
          email_or_username: email,
          username: email,
          password: password,
        }),
      });

      // Get raw response text first to handle non-JSON responses
      const rawText = await response.text();
      let result = null;
      
      try {
        result = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        // Server returned HTML or non-JSON (likely an error page)
        console.error('Non-JSON response from server:', rawText?.slice(0, 200));
        throw new Error(`Server error: ${response.status} ${response.statusText}. Please check if the server is running correctly.`);
      }

      if (!result) {
        throw new Error('Empty response from server.');
      }

      if (!response.ok || !result.success) {
        throw new Error(result?.message || `HTTP ${response.status}: Login failed.`);
      }

      // Validate user data exists before proceeding
      if (result.success && result.user) {
        // Validate user object has required fields
        if (!result.user.consumer_id) {
          throw new Error('Invalid user data received. Please try again.');
        }

        // Clear password field for security
        setPassword('');
        
        // Set user and navigate
        setUser(result.user);
        navigation.navigate('ConsumerDB', { user: result.user });
      } else {
        throw new Error('Login failed. Invalid response from server.');
      }
    } catch (error) {
      console.error('Login error:', error);
      Alert.alert('Login Failed', error.message || 'Unable to connect to the server. Please check your connection.');
      // Clear password on error for security
      setPassword('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    // Check if email is entered
    if (!email || !email.includes('@')) {
      Alert.alert("Error", "Please enter your email address first.");
      return;
    }

    // Set email and reset OTP digits
    setForgotPasswordEmail(email);
    setOtpDigits(['', '', '', '', '', '']);
    setForgotPasswordStep(1);
    setForgotPasswordModalVisible(true);
    
    // Automatically send OTP
    await handleSendOTP(email);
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
    const emailAddress = emailToUse || forgotPasswordEmail || email;
    if (!emailAddress || !emailAddress.includes('@')) {
      return;
    }

    setIsLoadingForgotPassword(true);
    try {
              const response = await fetch(`${API_BASE_URL}/forgot_password.php`, {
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
      const response = await fetch(`${API_BASE_URL}/verify_otp.php`, {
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
      const response = await fetch(`${API_BASE_URL}/reset_password.php`, {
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
        Alert.alert("Success", result.message || "Password has been reset successfully. You can now login with your new password.", [
          {
            text: "OK",
            onPress: () => {
              setForgotPasswordModalVisible(false);
              setForgotPasswordStep(1);
              setForgotPasswordEmail('');
              setOtpDigits(['', '', '', '', '', '']);
              setNewPassword('');
              setConfirmPassword('');
            }
          }
        ]);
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
    <View style={styles.bg}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Home' }] })} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1A5276" />
        </TouchableOpacity>
        <View style={{ width: 24 }} />
      </View>
      <View style={[styles.card, { width: CARD_WIDTH }]}>
        <View style={styles.logoCircle}>
          <Image source={require('../assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.title}>Consumer Login</Text>
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Email or Phone Number</Text>
          <TextInput
            style={styles.input}
            placeholder="Email or Phone Number *"
            placeholderTextColor="#aaa"
            value={email}
            onChangeText={setEmail}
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
        <TouchableOpacity style={styles.confirmButton} onPress={handleLogin} disabled={isSubmitting}>
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.confirmButtonText}>Login</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity onPress={handleForgotPassword}>
          <Text style={styles.forgotPasswordText}>Forget Password</Text>
        </TouchableOpacity>
        <View style={styles.signUpContainer}>
          <Text style={styles.signUpText}>Don't have an account? </Text>
          <TouchableOpacity onPress={() => navigation.navigate('ConsumerSignUp')}>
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
          <View style={[styles.modalContent, { width: CARD_WIDTH }]}>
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
                }} style={styles.backButton}>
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
  bg: {
    flex: 1,
    backgroundColor: '#E0F7FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    position: 'absolute',
    top: 40,
    left: 16,
    right: 16,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    padding: 6,
  },
  card: {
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
  confirmButton: {
    width: '100%',
    backgroundColor: '#1A5276',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.3,
  },
  forgotPasswordText: {
    color: '#fff',
    fontSize: 15,
    marginBottom: 16,
    textAlign: 'center',
  },
  signUpContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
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
  backButton: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  backButtonText: {
    color: '#1A5276',
    fontSize: 15,
    fontWeight: '500',
  },
});
