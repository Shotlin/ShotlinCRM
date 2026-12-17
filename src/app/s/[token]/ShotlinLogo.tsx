import Image from 'next/image';

// Original transparent artwork from the Shotlin agreement letterhead.
export function ShotlinLogo() {
  return <Image src="/signing/shotlin.png" alt="Shotlin" className="sign-logo" width={664} height={256} loading="eager" unoptimized/>;
}
