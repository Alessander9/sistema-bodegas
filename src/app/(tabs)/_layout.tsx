import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0F7A43',
        tabBarInactiveTintColor: '#64748B',
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '700',
          marginBottom: 4,
        },
        tabBarStyle: {
          height: 64,
          paddingTop: 6,
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E2E8F0',
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Vender',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="cart"
              size={size}
              color={typeof color === 'string' ? color : '#0F7A43'}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="inventario"
        options={{
          title: 'Productos',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="cube"
              size={size}
              color={typeof color === 'string' ? color : '#0F7A43'}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="fiados"
        options={{
          title: 'Fiados',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="people"
              size={size}
              color={typeof color === 'string' ? color : '#0F7A43'}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="caja"
        options={{
          title: 'Caja del día',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="cash"
              size={size}
              color={typeof color === 'string' ? color : '#0F7A43'}
            />
          ),
        }}
      />
    </Tabs>
  );
}
