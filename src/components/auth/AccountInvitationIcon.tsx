import Badge from '@mui/material/Badge'
import MailOutlineIcon from '@mui/icons-material/MailOutlined'
import AddCircleIcon from '@mui/icons-material/AddCircle'
import type { SvgIconProps } from '@mui/material/SvgIcon'

export default function AccountInvitationIcon(props: SvgIconProps) {
  return <Badge overlap="rectangular" anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
    badgeContent={<AddCircleIcon sx={{ fontSize: 13, borderRadius: '50%', bgcolor: 'background.paper' }} />}
    sx={{ '& .MuiBadge-badge': { minWidth: 0, height: 'auto', p: 0, transform: 'translate(20%, 10%)' } }}>
    <MailOutlineIcon {...props} />
  </Badge>
}
