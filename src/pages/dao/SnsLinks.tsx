import { Box, Link, Typography } from '@mui/material';
import { snsUrl } from '../../lib/dao/daoSns';
import type { SnsIds } from '../../lib/dao/daoSns';

/** 登録されている SNS の ID を、リンクにして並べる。 */
export default function SnsLinks({ ids }: { ids: SnsIds | undefined }) {
  if (!ids || (!ids.x && !ids.instagram)) return null;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5 }}>
      {(['x', 'instagram'] as const).map((kind) => ids[kind] && (
        <Typography key={kind} variant="body2" sx={{ wordBreak: 'break-all' }}>
          {kind === 'x' ? 'X' : 'Instagram'}: <Link href={snsUrl(kind, ids[kind])} target="_blank" rel="noopener noreferrer">@{ids[kind]}</Link>
        </Typography>
      ))}
    </Box>
  );
}
