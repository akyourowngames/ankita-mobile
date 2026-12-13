// Browser-only stand-in for react-native-safe-area-context: the harness has no notches.
import { View } from 'react-native';

export const SafeAreaView = View;
export const SafeAreaProvider = View;
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
export const initialWindowMetrics = { insets: { top: 0, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 0, height: 0 } };
