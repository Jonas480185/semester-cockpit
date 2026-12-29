import Image from "next/image";
import Link from "next/link";

export type Grant = { client_id: string; scope: string };
/** Everything an agent may still reach, one line each. */
export function ConnectionList({ grants }: { grants: Grant[] }) {
  return (
    <main className="auth-page">
      <section className="auth-card is-list">
        <Link href="/" className="auth-brand" prefetch={false}><Image src="/semester-mark.png" alt="" width={32} height={32} /><span>semester</span></Link>
        <div>
          <h1>Verbundene Agenten</h1>
          <p>{grants.length ? "Diese Verbindungen dürfen auf dein Semester zugreifen. Beendest du eine, verliert sie den Zugriff sofort." : "Noch ist kein Agent verbunden. Eine Verbindung startest du in ChatGPT oder einem anderen Agenten, hier erscheint sie danach."}</p>
        </div>
        {!!grants.length && (
          <ul className="grants">
            {grants.map((grant) => (
              <li key={grant.client_id}>
                <form action="/api/oauth/revoke" method="POST">
                  <div>
                    <b>{grant.scope === "read-write" ? "Darf lesen und schreiben" : "Darf nur lesen"}</b>
                    <p><code>{grant.client_id}</code></p>
                  </div>
                  <input type="hidden" name="client_id" value={grant.client_id} />
                  <button className="btn btn-line" aria-label={`Zugriff beenden für ${grant.client_id}`}>Zugriff beenden</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <Link className="link-button" href="/?view=Agentenbereich" prefetch={false}>Zurück zum Agentenbereich</Link>
      </section>
    </main>
  );
}
