import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

// Android apps now draw edge-to-edge, so the window no longer shrinks when the
// keyboard opens ("softwareKeyboardLayoutMode: resize" has no effect) and a
// bottom input ends up hidden behind the keyboard. This reports how much space
// the keyboard takes above the navigation bar, so a screen can lift its input
// by exactly that much. Always 0 on iOS, where KeyboardAvoidingView works.
export function useAndroidKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      setHeight(Math.max(0, Math.round(e.endCoordinates?.height ?? 0)));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}
