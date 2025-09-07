import { StatusBar } from "expo-status-bar";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { StyleSheet, Text, View, ActivityIndicator, SafeAreaView, TextInput, TouchableOpacity, Keyboard, Platform, TouchableWithoutFeedback } from "react-native";
import { LineChart } from "react-native-chart-kit";
import { Dimensions } from "react-native";
import { useFonts, Poppins_700Bold, Poppins_400Regular } from '@expo-google-fonts/poppins';
import * as Notifications from 'expo-notifications';

import { ADAFRUIT_USERNAME, AIO_KEY, FEED_KEY } from '@env';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function App() {

  const [energyDataPoints, setEnergyDataPoints] = useState([0]);
  const [totalEnergy, setTotalEnergy] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [seconds, setSeconds] = useState(0);

  // State for notification threshold and alert status
  const [energyThreshold, setEnergyThreshold] = useState('5'); // Threshold in MWh
  const [inputValue, setInputValue] = useState('5');
  const [isAlertActive, setIsAlertActive] = useState(false);
  const notificationMuted = useRef(false);

  let [fontsLoaded] = useFonts({
    Poppins_700Bold,
    Poppins_400Regular,
  });

  // Function to schedule a push notification
  async function schedulePushNotification(currentEnergy, isTest = false) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: isTest ? "📱 Test Notification" : "💡 Energy Alert!",
        body: isTest ? "This is a test notification to check if alerts are working." : `Total energy has exceeded ${energyThreshold}Wh. Current usage: ${currentEnergy.toFixed(2)}Wh.`,
      },
      trigger: { seconds: 1 },
    });
  }

  // Function to register for push notifications
  useEffect(() => {
    async function registerForPushNotificationsAsync() {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF231F7C',
        });
      }
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') {
        alert('Failed to get push token for push notification!');
      }
    }
    registerForPushNotificationsAsync();
  }, []);

  // Function to fetch the latest data point from Adafruit IO
  const fetchData = useCallback(async () => {
    const url = `https://io.adafruit.com/api/v2/${ADAFRUIT_USERNAME}/feeds/${FEED_KEY}/data/last`;
    try {
      const response = await fetch(url, { headers: { "X-AIO-Key": AIO_KEY, "Content-Type": "application/json" } });
      if (!response.ok) throw new Error(`Failed to fetch: ${response.status}`);
      const data = await response.json();
      const powerValue = parseFloat(data.value) * 1000;

      if (!isNaN(powerValue)) {
        // Calculate energy consumed in the last 2 seconds (Power * time)
        // Convert from Watt-seconds to Watt-hours by dividing by 3600
        const incrementalEnergyWh = (powerValue * 2) / 3600;

        setTotalEnergy(prevEnergy => {
          const newTotalEnergy = prevEnergy + incrementalEnergyWh;


          if (newTotalEnergy > parseFloat(energyThreshold) && !notificationMuted.current) {
            setIsAlertActive(true);
            schedulePushNotification(newTotalEnergy);
            
          } else if (newTotalEnergy < parseFloat(energyThreshold)) {
            notificationMuted.current = false;
            setIsAlertActive(false);
          }

          setEnergyDataPoints(prevPoints => [...prevPoints, newTotalEnergy].slice(-50));
          return newTotalEnergy;
        });
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      if (isLoading) setIsLoading(false);
    }
  }, [energyThreshold, isLoading, isAlertActive]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => {
      fetchData();
      setSeconds(prevSeconds => prevSeconds + 2);
    }, 2000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleSetThreshold = () => {
    if (inputValue && !isNaN(inputValue)) {
      setEnergyThreshold(inputValue);
      Keyboard.dismiss();
    }
  };


  // Function for stopping alerts
  const handleStopAlerts = () => {
    notificationMuted.current = true;
    setIsAlertActive(false);
  };

  const handleTestNotification = () => schedulePushNotification(totalEnergy, true);

  const chartData = {
    labels: energyDataPoints.map((_, index) => (index % 5 === 0 ? `${seconds - (energyDataPoints.length - 1 - index) * 2}s` : '')),
    datasets: [{ data: energyDataPoints, strokeWidth: 2 }],
  };

  // Chart configuration
  const chartConfig = {
    backgroundColor: "#1e1e1e",
    backgroundGradientFrom: "#081c24",
    backgroundGradientTo: "#0d2f3b",
    decimalPlaces: 3,
    color: (opacity = 1) => `rgba(0, 255, 255, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(255, 255, 255, ${opacity})`,
    style: { borderRadius: 16 },
    propsForDots: { r: "0", strokeWidth: "0" },
    propsForLabels: { fontSize: 10, fontFamily: 'Poppins_400Regular' },
  };

  if (!fontsLoaded) {
    return <SafeAreaView style={styles.container}><ActivityIndicator size="large" color="#00ffff" /></SafeAreaView>;
  }

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <SafeAreaView style={styles.container}>
        {isAlertActive ? (
          <View style={styles.warningContainer}>
            <Text style={styles.warningIcon}>💡</Text>
            <Text style={styles.warningTitle}>Energy Threshold Reached!</Text>
            <Text style={styles.warningBody}>
              Total consumption has exceeded the {energyThreshold}MWh threshold.
              Current usage: {totalEnergy.toFixed(2)}MWh
            </Text>
            <TouchableOpacity style={styles.stopButton} onPress={handleStopAlerts}>
              <Text style={styles.stopButtonText}>Stop Alert</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={styles.title}>Real-Time Energy Consumption</Text>
            <View style={styles.chartContainer}>
              {isLoading ? (
                <View style={styles.loadingContainer}><ActivityIndicator size="large" color="#00ffff" /><Text style={styles.loadingText}>Fetching initial data...</Text></View>
              ) : (
                <LineChart data={chartData} width={Dimensions.get("window").width - 30} height={280} yAxisSuffix=" MWh" yAxisInterval={1} chartConfig={chartConfig} bezier style={styles.chart} fromZero={true} yLabelsOffset={5} segments={5} />
              )}
            </View>
            <View style={styles.thresholdContainer}>
              <Text style={styles.thresholdLabel}>Notification Threshold (MWh)</Text>
              <View style={styles.inputRow}>
                <TextInput style={styles.input} onChangeText={setInputValue} value={inputValue} placeholder="e.g., 5" placeholderTextColor="#555" keyboardType="numeric" />
                <TouchableOpacity style={styles.button} onPress={handleSetThreshold}><Text style={styles.buttonText}>Set</Text></TouchableOpacity>
              </View>
              <TouchableOpacity style={styles.testButton} onPress={handleTestNotification}><Text style={styles.testButtonText}>Test Notification</Text></TouchableOpacity>
            </View>
          </>
        )}
        <StatusBar style="light" />
      </SafeAreaView>
    </TouchableWithoutFeedback>
  );
}

// Styles for the components
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050d10",
    alignItems: "center",
    paddingHorizontal: 15,
  },
  title: {
    fontSize: 26,
    fontFamily: 'Poppins_700Bold',
    color: "white",
    marginTop: 20,
    marginBottom: 20,
    textAlign: 'center',
  },
  chartContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  chart: { marginVertical: 8, borderRadius: 16 },
  loadingContainer: { height: 280, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 10, color: "white", fontSize: 16 },
  thresholdContainer: { width: '100%', padding: 20, backgroundColor: '#081c24', borderRadius: 16, marginBottom: 20 },
  thresholdLabel: { color: 'white', fontFamily: 'Poppins_400Regular', fontSize: 16, textAlign: 'center', marginBottom: 10 },
  inputRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  input: { flex: 1, height: 50, backgroundColor: '#0d2f3b', borderRadius: 10, paddingHorizontal: 15, color: 'white', fontFamily: 'Poppins_400Regular', fontSize: 16, marginRight: 10 },
  button: { paddingVertical: 15, paddingHorizontal: 30, backgroundColor: '#00ffff', borderRadius: 10 },
  buttonText: { color: '#050d10', fontFamily: 'Poppins_700Bold', fontSize: 16 },
  testButton: { paddingVertical: 15, backgroundColor: '#0d2f3b', borderRadius: 10, borderWidth: 1, borderColor: '#00ffff' },
  testButtonText: { color: '#00ffff', fontFamily: 'Poppins_700Bold', fontSize: 16, textAlign: 'center' },
  warningContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    padding: 20,
  },
  warningIcon: {
    fontSize: 80,
    marginBottom: 20,
  },
  warningTitle: {
    fontSize: 32,
    fontFamily: 'Poppins_700Bold',
    color: '#ffc107',
    textAlign: 'center',
    marginBottom: 10,
  },
  warningBody: {
    fontSize: 18,
    fontFamily: 'Poppins_400Regular',
    color: 'white',
    textAlign: 'center',
    marginBottom: 40,
    lineHeight: 26,
  },
  stopButton: {
    paddingVertical: 20,
    paddingHorizontal: 50,
    backgroundColor: '#ffc107',
    borderRadius: 10,
  },
  stopButtonText: {
    color: '#050d10',
    fontFamily: 'Poppins_700Bold',
    fontSize: 18,
  },
});

