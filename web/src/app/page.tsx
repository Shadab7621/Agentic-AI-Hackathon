import { FrontView } from '@/views/FrontView';
import { LEVEL_SCRIPT } from '@/lib/level-script';

export default function FrontPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LEVEL_SCRIPT }} />
      <FrontView />
    </>
  );
}
