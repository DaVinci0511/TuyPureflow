import React, { useEffect, useState } from 'react';
import { Text, StyleSheet, Dimensions, View, TouchableOpacity, Image } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { API_BASE_URL } from '../config/api';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';

// Screens
import DistributorDB from './DistributorDB';
import OrdersScreen from './OrdersScreen';
import InventoryScreen from './InventoryScreen';
import MessagesScreen from './MessagesScreen';
import TextScreen from './TextScreen';
import AnalyticsScreen from './AnalyticsScreen';
import CustomerScreen from './CustomerScreen';
import SettingsScreen from './SettingsScreen';
import DistributorNotificationScreen from './DistributorNotificationScreen';
import OnsiteOrderingScreen from './OnsiteOrderingScreen';
import CertificatesScreen from './CertificatesScreen';
import DeliveryScreen from './DeliveryScreen';
import PaymentsScreen from './PaymentsScreen';
import DeliveryRiderScreen from './DeliveryRiderScreen';

const Stack = createStackNavigator();

export default function DistributorDrawerNavigator({ route }) {
  const distributor = route?.params?.distributor;
  const [shopName, setShopName] = useState('');
  const [shopImagePath, setShopImagePath] = useState(null);
  const [shopImageBase64, setShopImageBase64] = useState(null);

  const screenWidth = Dimensions.get('window').width;

  useEffect(() => {
    if (distributor?.distributor_id) {
      fetch(`${API_BASE_URL}/get_shop_details.php?distributor_id=${distributor.distributor_id}`)
        .then(async (res) => {
          const text = await res.text();
          try {
            const data = text ? JSON.parse(text) : null;
            if (data && data.success && data.shop) {
              setShopName(data.shop.name || data.shop.business_name || '');
              setShopImagePath(data.shop.logo_image_path || data.shop.shop_image_path || null);
              setShopImageBase64(data.shop.logo_image_base64 || data.shop.shop_image_base64 || null);
            }
          } catch (e) {
            console.log('Error parsing shop details:', e);
          }
        })
        .catch(() => {});
    }
  }, [distributor]);

  // Refetch whenever screen regains focus (e.g., after uploading a photo)
  useFocusEffect(
    React.useCallback(() => {
      if (!distributor?.distributor_id) return;
      let cancelled = false;
      const run = async () => {
        try {
          const res = await fetch(`${API_BASE_URL}/get_shop_details.php?distributor_id=${distributor.distributor_id}`);
          const text = await res.text();
          const data = text ? JSON.parse(text) : null;
          if (!cancelled && data && data.success && data.shop) {
            setShopName(data.shop.name || data.shop.business_name || '');
            setShopImagePath(data.shop.logo_image_path || data.shop.shop_image_path || null);
            setShopImageBase64(data.shop.logo_image_base64 || data.shop.shop_image_base64 || null);
          }
        } catch {}
      };
      run();
      return () => { cancelled = true; };
    }, [distributor?.distributor_id])
  );

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen
        name="Dashboard"
        component={DistributorDB}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Orders"
        component={OrdersScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Inventory"
        component={InventoryScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Messages"
        component={MessagesScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Text"
        component={TextScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Analytics"
        component={AnalyticsScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Customers"
        component={CustomerScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Certificates"
        component={CertificatesScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="Delivery"
        component={DeliveryScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="DistributorNotification"
        component={DistributorNotificationScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="OnsiteOrdering"
        component={OnsiteOrderingScreen}
        initialParams={{ distributor }}
        options={{ title: 'Onsite Ordering' }}
      />
      <Stack.Screen
        name="Payments"
        component={PaymentsScreen}
        initialParams={{ distributor }}
      />
      <Stack.Screen
        name="DeliveryRider"
        component={DeliveryRiderScreen}
        initialParams={{ distributor }}
      />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  // No styles needed for now
});
