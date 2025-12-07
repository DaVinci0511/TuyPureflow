// Jest setup file to fix jest-expo compatibility issues
import 'react-native-gesture-handler/jestSetup';

// Fix for jest-expo Object.defineProperty issue with React 19
// Ensure UIManager exists before jest-expo tries to use it
const mockNativeModules = require('react-native/Libraries/BatchedBridge/NativeModules');
if (!mockNativeModules.UIManager) {
  mockNativeModules.UIManager = {};
}
if (!mockNativeModules.NativeUnimoduleProxy) {
  mockNativeModules.NativeUnimoduleProxy = {
    viewManagersMetadata: {},
  };
}

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Silence the warning: Animated: `useNativeDriver` is not supported
jest.mock('react-native/Libraries/Animated/NativeAnimatedHelper');

// Mock expo modules
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(() => Promise.resolve({ coords: { latitude: 0, longitude: 0 } })),
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(() => Promise.resolve({ cancelled: true })),
  launchCameraAsync: jest.fn(() => Promise.resolve({ cancelled: true })),
}));

// Fix for Object.defineProperty issue
if (typeof global !== 'undefined') {
  global.console = {
    ...console,
    warn: jest.fn(),
    error: jest.fn(),
  };
}

