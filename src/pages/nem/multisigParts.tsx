import { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useTranslation } from 'react-i18next';
import BackButton from '../../components/BackButton';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import MessageDialog from '../../components/MessageDialog';
import PasswordDialog from '../../components/PasswordDialog';
import { getNemNetworkConfig } from '../../lib/nem/network';
import { SymbolSendError } from '../../lib/symbol/api';
import ConfirmLayout from '../../components/ConfirmLayout';

export interface NemConfirmRow { label: string; value: string; big?: boolean; cost?: boolean; total?: boolean }

/** Address prefix of the current network: N (mainnet) or T (testnet). */
export const nemAddressPrefix = () => (getNemNetworkConfig().networkByte === 0x68 ? 'N' : 'T');

export function classifyNemMultisigError(error: unknown): { kind: string; detail: string } {
  const code = error instanceof SymbolSendError ? error.code : '';
  const detail = error instanceof Error ? error.message : String(error);
  const c = code.toUpperCase();
  if (c.includes('INSUFFICIENT_BALANCE')) return { kind: 'insufficient_balance', detail };
  if (c.includes('DEADLINE') || c.includes('TIMESTAMP')) return { kind: 'deadline', detail };
  if (c.includes('WRONG_NETWORK')) return { kind: 'wrong_network', detail };
  if (c.includes('NOT_A_COSIGNER')) return { kind: 'not_cosigner', detail };
  if (c.includes('MULTISIG')) return { kind: 'prohibited', detail: code };
  return { kind: 'unknown', detail: code && code !== detail ? `${code}: ${detail}` : detail };
}

/** The confirm step: a summary, then password -> send. `onPassword` throws on failure. */
export function NemConfirmScreen({ rows, onBack, onPassword }: { rows: NemConfirmRow[]; onBack: () => void; onPassword: (password: string) => Promise<void> }) {
  const { t } = useTranslation();
  const [showCaution, setShowCaution] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sendError, setSendError] = useState<{ kind: string; detail: string } | null>(null);

  const onPass = async (password: string) => {
    setSending(true);
    try {
      await onPassword(password);
    } catch (e) {
      if (e instanceof Error && e.message === 'invalid_password') setErrorMessage(t('wallet.invalid_key'));
      else setSendError(classifyNemMultisigError(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <BackButton onBack={onBack} />
      <ConfirmLayout
        rows={rows}
        costTitle={t('common.fee')}
        footer={(
          <>
            <Typography variant="body2" align="center">{sending ? t('nemmultisig.sending') : t('multisig.confirm_ready')}</Typography>
            <Button variant="contained" color="primary" size="large" fullWidth disabled={sending} onClick={() => setShowPassword(true)} startIcon={<LockOutlinedIcon />} sx={{ py: 1.5 }}>
              {t('multisig.confirm_password')}
            </Button>

          </>
        )}
      />
      <MessageDialog open={showCaution} title={t('multisig.confirm_title')} texts={t('nemmultisig.confirm_dialog_message', { returnObjects: true }) as string[]} onClose={() => setShowCaution(false)} />

      <PasswordDialog open={showPassword} mode="check" popup onClose={() => setShowPassword(false)} onPass={onPass} />
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
      <MessageDialog
        open={sendError != null}
        variant="error"
        title={sendError ? t(`nemmultisig.error_${sendError.kind}_title`) : ''}
        texts={sendError ? (t(`nemmultisig.error_${sendError.kind}_message`, { returnObjects: true, detail: sendError.detail }) as string[]) : []}
        onClose={() => setSendError(null)}
      />
    </Box>
  );
}

