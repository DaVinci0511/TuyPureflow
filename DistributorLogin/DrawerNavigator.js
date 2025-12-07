import React, { useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, Alert } from 'react-native';
import { API_BASE_URL } from '../config/api';
import { DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';
import { LinearGradient } from 'expo-linear-gradient';

export default function CustomDrawerContent(props) {
  const { distributor, shopName, shopImagePath, shopImageBase64 } = props;
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);
  const [imageError, setImageError] = React.useState(false);
  
  // Rapid-click protection
  const logoutLockRef = useRef(false);
  const lastLogoutTimeRef = useRef(0);
  
  // Component mount check
  const isMountedRef = useRef(true);
  
  React.useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  
  const handleImageError = (error) => {
    console.log('Image error in drawer:', error);
    if (isMountedRef.current) {
      setImageError(true);
    }
  };
  
  const handleLogout = () => {
    // Prevent duplicate logout attempts
    if (isLoggingOut || logoutLockRef.current) return;
    
    const now = Date.now();
    if (now - lastLogoutTimeRef.current < 1000) return; // Debounce 1 second
    
    logoutLockRef.current = true;
    lastLogoutTimeRef.current = now;
    
    Alert.alert(
      'Logout',
      'Are you sure you want to logout? You will need to login again to access your account.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoggingOut(true);
              
              // Close drawer first
              props.navigation.closeDrawer();
              
              // Small delay to ensure drawer closes smoothly
              await new Promise(resolve => setTimeout(resolve, 300));
              
              // Clear any distributor session data (if stored locally)
              // Navigate to home screen
              props.navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
              
              // Reset state after navigation
              setTimeout(() => {
                setIsLoggingOut(false);
                logoutLockRef.current = false;
              }, 500);
              
            } catch (error) {
              console.error('Logout error:', error);
              Alert.alert('Error', 'An error occurred during logout. Please try again.');
              setIsLoggingOut(false);
              logoutLockRef.current = false;
            }
          },
        },
      ]
    );
  };

  // Safe image source helper
  const getImageSource = () => {
    try {
      if (!imageError && shopImageBase64 && shopImageBase64.trim() !== '') {
        return { uri: `data:image/jpeg;base64,${shopImageBase64}` };
      } else if (!imageError && shopImagePath && shopImagePath.trim() !== '') {
        const uri = shopImagePath.startsWith('http') 
          ? shopImagePath 
          : `${API_BASE_URL}/${shopImagePath}`;
        return { uri };
      }
    } catch (error) {
      console.error('Error getting image source:', error);
    }
    return require('../assets/Icon1.png');
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.avatarContainer}>
          <Image 
              source={getImageSource()} 
            style={styles.avatar} 
              resizeMode={shopImageBase64 || shopImagePath ? "cover" : "contain"}
              onError={handleImageError}
              defaultSource={require('../assets/Icon1.png')}
            />
          </View>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={styles.welcomeText}>Welcome Back!</Text>
            <Text style={styles.userText} numberOfLines={1}>
              {distributor?.name || 'Owner'} of {shopName || '...'}
            </Text>
          </View>
        </View>
      </LinearGradient>
      
      <DrawerContentScrollView 
        {...props} 
        style={styles.drawerContent}
        contentContainerStyle={styles.drawerContentContainer}
        showsVerticalScrollIndicator={true}
        nestedScrollEnabled={true}
        scrollEnabled={true}
      >
        <View style={styles.drawerItems}>
          <DrawerItemList {...props} />
        </View>
      </DrawerContentScrollView>
      
      <View style={styles.bottomSection}>
        <TouchableOpacity 
          style={[styles.logoutButton, isLoggingOut && styles.logoutButtonDisabled]} 
          onPress={handleLogout} 
          disabled={isLoggingOut}
        >
          <Text style={styles.logoutIcon}>{isLoggingOut ? '⏳' : '🚪'}</Text>
          <Text style={styles.logoutText}>{isLoggingOut ? 'Logging out...' : 'Logout'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f7fb',
  },
  header: {
    padding: 20,
    paddingTop: 40,
    paddingBottom: 30,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#ffffff22',
    overflow: 'hidden',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#ffffff22',
  },
  welcomeText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 5,
  },
  userText: {
    color: '#fff',
    fontSize: 16,
    opacity: 0.9,
  },
  drawerContent: {
    flex: 1,
    backgroundColor: '#f4f7fb',
  },
  drawerContentContainer: {
    paddingBottom: 20,
  },
  drawerItems: {
    paddingTop: 10,
  },
  bottomSection: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#e0eaf0',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
    borderRadius: 12,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  logoutIcon: {
    fontSize: 24,
    marginRight: 15,
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ff3b30',
  },
  logoutButtonDisabled: {
    opacity: 0.5,
  },
}); 