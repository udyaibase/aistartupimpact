import ProfileContent from '@/components/profile/ProfileContent';
import PublicProfileEditor from '@/components/founder/PublicProfileEditor';

export const metadata = { title: 'Profile' };

export default function FounderProfilePage() {
  return <ProfileContent showBack={true} publicPage={<PublicProfileEditor />} />;
}
