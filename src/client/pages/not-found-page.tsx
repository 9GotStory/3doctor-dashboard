import { Link } from 'react-router';
import { PageTitle } from '@/components/page-title';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <PageTitle page="ไม่พบหน้า" />
      <div className="text-center">
        <p className="text-6xl font-extrabold text-primary mb-2">404</p>
        <p className="text-xl font-semibold mb-1">ไม่พบหน้าที่คุณค้นหา</p>
        <p className="text-muted-foreground mb-6">หน้าอาจถูกย้ายหรือลบไปแล้ว</p>
        <Button asChild>
          <Link to="/">กลับหน้าหลัก</Link>
        </Button>
      </div>
    </div>
  );
}
