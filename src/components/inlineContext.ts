import { createContext } from 'react';

// 設定パネルの中では true。中で使う部品（モザイクの画像選びなど）は、ポップアップにせず、その場に出す。
export const InlineContext = createContext(false);
