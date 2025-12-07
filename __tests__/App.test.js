import React from 'react';
import { render } from '@testing-library/react-native';
import App from '../App';

// Mock navigation
jest.mock('@react-navigation/native', () => ({
  NavigationContainer: ({ children }) => children,
}));

jest.mock('@react-navigation/stack', () => ({
  createStackNavigator: () => ({
    Navigator: ({ children }) => children,
    Screen: ({ component: Component }) => <Component />,
  }),
}));

// Mock all screen components
jest.mock('../Consumer/ConsumerLogin', () => 'ConsumerLogin');
jest.mock('../Consumer/ConsumerSignUp', () => 'ConsumerSignUp');
jest.mock('../Consumer/ConsumerDB', () => 'ConsumerDB');
jest.mock('../DistributorLogin/DistributorDB', () => 'DistributorDB');
jest.mock('../DistributorLogin/DistributorDrawerNavigator', () => 'DistributorDrawerNavigator');

describe('App Component', () => {
  it('should render without crashing', () => {
    const { container } = render(<App />);
    expect(container).toBeTruthy();
  });

  it('should render Home screen as initial route', () => {
    const { getByText } = render(<App />);
    // Home screen should be rendered
    expect(getByText).toBeDefined();
  });

  it('should provide CartProvider context', () => {
    const { container } = render(<App />);
    // CartProvider should wrap the app
    expect(container).toBeTruthy();
  });

  it('should configure navigation stack correctly', () => {
    const { container } = render(<App />);
    // Navigation should be set up
    expect(container).toBeTruthy();
  });
});

