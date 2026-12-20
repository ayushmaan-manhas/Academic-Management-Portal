import { useMotionPreference } from '../../motion/motion-preference.tsx';
import { Switch } from './switch.tsx';

// The in-app "Reduce motion" switch. When the device itself asks for reduced motion,
// the switch shows as on and can't be turned off here.
export function ReduceMotionSwitch({ className }: { className?: string }) {
  const { userReduced, systemReduced, setUserReduced } = useMotionPreference();

  return (
    <Switch
      label="Reduce motion"
      {...(systemReduced ? { description: 'On, because your device asks for it.' } : {})}
      checked={userReduced || systemReduced}
      disabled={systemReduced}
      onChange={(event) => setUserReduced(event.currentTarget.checked)}
      {...(className ? { className } : {})}
    />
  );
}
