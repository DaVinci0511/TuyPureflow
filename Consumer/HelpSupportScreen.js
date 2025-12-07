import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ProfileHeader from './components/ProfileHeader';

const FAQ_ITEMS = [
  {
    question: 'How do I order through text?',
    answer: 'You can place an order by sending a text message to the shop number. Here\'s how:\n\n1. Find the shop number (e.g., 09197511005)\n2. Send a text message with the following format:\n\nGallon (quantity): [number]\nGallon type (Round Container, Container W/ faucet, Slim Container): [type]\n\nExample message:\nGallon (quantity): 2\nGallon type (Round Container, Container W/ faucet, Slim Container): Round Container\n\nThe shop will process your order and confirm via text message.',
  },
  {
    question: 'How do I reschedule a delivery?',
    answer: 'Go to Scheduled Orders, choose the order, and tap "Reschedule". You can pick a new date and time instantly.',
  },
  {
    question: 'What should I do if my order is delayed?',
    answer: 'Use Track Order to check the rider location. If the status is stale, tap "Contact Rider" from the detail screen or message support below.',
  },
  {
    question: 'How can I update my delivery address?',
    answer: 'Open Profile > Account Information > Change Address. You can pin your new location on the map and save it.',
  },
];

export default function HelpSupportScreen({ navigation }) {
  const [expanded, setExpanded] = useState(null);

  const toggleFaq = (index) => {
    setExpanded(expanded === index ? null : index);
  };

  return (
    <View style={styles.screen}>
      <ProfileHeader title="Help & Support" navigation={navigation} />
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.supportCard}>
          <Text style={styles.cardTitle}>Need quick help?</Text>
          <Text style={styles.cardSubtitle}>We’re here 7 days a week, 8am - 8pm</Text>
          <View style={styles.supportActions}>
            <TouchableOpacity
              style={styles.supportButton}
              onPress={() => Linking.openURL('tel:+639123456789')}
            >
              <Ionicons name="call" size={18} color="#fff" />
              <Text style={styles.supportButtonText}>Call Support</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.supportButton, styles.secondaryButton]}
              onPress={() => Linking.openURL('mailto:support@tuypureflow.com')}
            >
              <Ionicons name="mail" size={18} color="#3578C9" />
              <Text style={[styles.supportButtonText, { color: '#3578C9' }]}>Email Us</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>
          {FAQ_ITEMS.map((faq, index) => (
            <View key={faq.question} style={styles.faqItem}>
              <TouchableOpacity style={styles.faqHeader} onPress={() => toggleFaq(index)}>
                <Text style={styles.faqQuestion}>{faq.question}</Text>
                <Ionicons
                  name={expanded === index ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color="#3578C9"
                />
              </TouchableOpacity>
              {expanded === index && (
                <Text style={styles.faqAnswer}>{faq.answer}</Text>
              )}
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Still need help?</Text>
          <Text style={styles.sectionDescription}>
            Send us a message and our team will reply within a few minutes.
          </Text>
          <TouchableOpacity style={styles.chatButton} onPress={() => Linking.openURL('https://m.me/tuypureflow')}>
            <Ionicons name="chatbubbles" size={20} color="#fff" />
            <Text style={styles.chatButtonText}>Start Live Chat</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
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
  },
  supportCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 18,
    elevation: 2,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#263238',
  },
  cardSubtitle: {
    color: '#607D8B',
    marginTop: 4,
  },
  supportActions: {
    flexDirection: 'row',
    marginTop: 16,
  },
  supportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3578C9',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 10,
  },
  secondaryButton: {
    backgroundColor: '#E3F2FD',
  },
  supportButtonText: {
    color: '#fff',
    fontWeight: '600',
    marginLeft: 8,
  },
  section: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#263238',
    marginBottom: 12,
  },
  sectionDescription: {
    color: '#607D8B',
    marginBottom: 12,
  },
  faqItem: {
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#ECEFF1',
    paddingBottom: 10,
  },
  faqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  faqQuestion: {
    fontSize: 15,
    fontWeight: '600',
    color: '#263238',
    flex: 1,
    marginRight: 8,
  },
  faqAnswer: {
    marginTop: 6,
    color: '#607D8B',
    lineHeight: 20,
  },
  chatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3578C9',
    borderRadius: 24,
    paddingVertical: 12,
    marginTop: 8,
  },
  chatButtonText: {
    color: '#fff',
    fontWeight: '600',
    marginLeft: 6,
    fontSize: 16,
  },
});

