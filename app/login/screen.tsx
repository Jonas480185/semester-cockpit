import Image from "next/image";
import Link from "next/link";
import LoginForm from "./form";

/** What the visitor sees; the page around it decides who gets here. */
export function LoginScreen({ expired = false }: { expired?: boolean }) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link href="/" className="auth-brand" prefetch={false}><Image src="/semester-mark.png" alt="" width={32} height={32} /><span>semester</span></Link>
        <LoginForm expired={expired} />
      </section>
    </main>
  );
}
