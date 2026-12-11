import LanguageMenu from './LanguageMenu';
import { NOTICE_LANGUAGES } from './notice-translations';

/**
 * The language chooser at the top of the policy and of every translated notice: a small drop-down showing the
 * language being read. Only the names are handed to the browser, not the notices themselves.
 */
export default function LanguagePicker({ current }: { current: string }) {
  const options = [{ code: 'en', name: 'English', english: 'Default' }, ...NOTICE_LANGUAGES];
  return <LanguageMenu options={options} current={current} />;
}
