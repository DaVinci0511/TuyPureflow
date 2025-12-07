import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

export default function useSafeBackHandler(navigation, fallbackRoute = 'Dashboard') {
  const guardRef = useRef(false);

  useEffect(() => {
    const handleBackPress = () => {
      if (guardRef.current) return true;
      guardRef.current = true;

      if (navigation.canGoBack()) {
        navigation.goBack();
      } else if (fallbackRoute) {
        navigation.navigate(fallbackRoute);
      }

      setTimeout(() => {
        guardRef.current = false;
      }, 500);

      return true;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
    return () => subscription.remove();
  }, [navigation, fallbackRoute]);
}

