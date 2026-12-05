import { fireEvent, render, screen } from '@testing-library/react-native';

import { AvatarStack, Button, Chip, initialOf } from '@/components';
import { parseEnv } from '@/config/env';

describe('UI primitives', () => {
  it('Button fires onPress and blocks presses while loading', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<Button label="Accept" onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<Button label="Accept" onPress={onPress} loading />);
    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Chip exposes its selected state', async () => {
    await render(<Chip label="Board games" selected onPress={() => undefined} />);
    expect(screen.getByRole('checkbox', { name: 'Board games' })).toBeChecked();
  });

  it('AvatarStack shows initials only and an overflow count', async () => {
    await render(<AvatarStack firstNames={['Maya', 'Devon', 'Priya']} max={2} />);
    expect(screen.getByText('M')).toBeOnTheScreen();
    expect(screen.getByText('D')).toBeOnTheScreen();
    expect(screen.getByText('+1')).toBeOnTheScreen();
    expect(screen.queryByText('Maya')).toBeNull();
    expect(initialOf('  kenji')).toBe('K');
  });
});

describe('env', () => {
  it('defaults to mock mode', () => {
    expect(parseEnv({})).toEqual({
      EXPO_PUBLIC_API_MODE: 'mock',
      EXPO_PUBLIC_API_URL: undefined,
      EXPO_PUBLIC_DEMO_EMPTY_NEARBY: false,
    });
  });

  it('requires an API URL in remote mode', () => {
    expect(() => parseEnv({ EXPO_PUBLIC_API_MODE: 'remote' })).toThrow(/EXPO_PUBLIC_API_URL/);
    expect(
      parseEnv({ EXPO_PUBLIC_API_MODE: 'remote', EXPO_PUBLIC_API_URL: 'https://api.example.com' })
        .EXPO_PUBLIC_API_URL,
    ).toBe('https://api.example.com');
  });
});
