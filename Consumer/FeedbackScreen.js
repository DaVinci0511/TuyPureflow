import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ProfileHeader from './components/ProfileHeader';

const RATING_OPTIONS = [
  { label: 'Excellent', icon: 'happy', value: 5 },
  { label: 'Good', icon: 'thumbs-up', value: 4 },
  { label: 'Okay', icon: 'remove-circle', value: 3 },
  { label: 'Poor', icon: 'sad', value: 2 },
  { label: 'Terrible', icon: 'thumbs-down', value: 1 },
];

export default function FeedbackScreen({ navigation }) {
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submitFeedback = async () => {
    if (!message.trim()) {
      Alert.alert('Feedback Required', 'Please share your experience before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      // TODO: Wire up API endpoint
      await new Promise(resolve => setTimeout(resolve, 800));
      Alert.alert('Thank you!', 'We appreciate your feedback.');
      setMessage('');
      setRating(5);
    } catch (error) {
      Alert.alert('Error', 'Unable to send feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ProfileHeader title="Feedback" navigation={navigation} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <Text style={styles.introTitle}>Help us improve PureFlow</Text>
          <Text style={styles.introText}>
            Tell us what you love and what we can do better.
          </Text>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Overall experience</Text>
            <View style={styles.ratingRow}>
              {RATING_OPTIONS.map(option => (
                <TouchableOpacity
                  key={option.value}
                  style={[
                    styles.ratingChip,
                    rating === option.value && styles.ratingChipSelected,
                  ]}
                  onPress={() => setRating(option.value)}
                >
                  <Ionicons
                    name={rating === option.value ? `${option.icon}` : `${option.icon}-outline`}
                    size={20}
                    color={rating === option.value ? '#fff' : '#3578C9'}
                  />
                  <Text
                    style={[
                      styles.ratingLabel,
                      rating === option.value && { color: '#fff' },
                    ]}
                  >
                    {option.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Share your thoughts</Text>
            <TextInput
              multiline
              placeholder="Tell us about your delivery, the app, or anything else..."
              value={message}
              onChangeText={setMessage}
              style={styles.textArea}
              textAlignVertical="top"
            />
          </View>

          <TouchableOpacity
            style={[styles.submitButton, submitting && { opacity: 0.6 }]}
            onPress={submitFeedback}
            disabled={submitting}
          >
            <Text style={styles.submitText}>
              {submitting ? 'Sending...' : 'Submit Feedback'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#3578C9',
  },
  container: {
    padding: 16,
    backgroundColor: '#F4F7FB',
    flexGrow: 1,
  },
  introTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#263238',
  },
  introText: {
    color: '#607D8B',
    marginTop: 4,
    marginBottom: 16,
  },
  sectionCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
    color: '#263238',
  },
  ratingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  ratingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3578C9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    marginBottom: 10,
    width: '48%',
  },
  ratingChipSelected: {
    backgroundColor: '#3578C9',
  },
  ratingLabel: {
    marginLeft: 8,
    color: '#3578C9',
    fontWeight: '600',
  },
  textArea: {
    minHeight: 140,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: '#263238',
  },
  submitButton: {
    backgroundColor: '#3578C9',
    borderRadius: 24,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
    elevation: 2,
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

