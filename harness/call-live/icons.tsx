// Browser-only stand-in for the icon font: a centered dot keeps the layout honest.
import React from 'react';
import { Text } from 'react-native';

const Ionicons = ({ name: _name, size = 20, color }: { name: string; size?: number; color?: string }) =>
  <Text style={{ fontSize: size, lineHeight: size, color }}>•</Text>;
Ionicons.glyphMap = {};

export default Ionicons;
