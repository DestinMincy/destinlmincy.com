import { FormspreeForm } from "@/components/marketing/home/FormspreeForm";

/** "Tell me what you keep doing by hand." Short form on M01, M02 and M06. */
export function QuickContact() {
  return (
    <section className="wrap mk-sec-ask" aria-labelledby="ask-title">
      <div className="mk-sec-ask__copy">
        <h2 id="ask-title" className="disp mk-sec-h2">
          Tell me what you keep doing by hand.
        </h2>
        <p className="mk-sec-p">
          A few sentences is plenty. I read every message myself and reply within two business days.
        </p>
      </div>
      <FormspreeForm className="mk-sec-ask__form">
        <div className="mk-sec-pair">
          <div className="field">
            <label htmlFor="ask-name">Name</label>
            <input id="ask-name" className="input" name="name" type="text" autoComplete="name" required />
          </div>
          <div className="field">
            <label htmlFor="ask-email">Email</label>
            <input id="ask-email" className="input" name="email" type="email" autoComplete="email" required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ask-message">The task</label>
          <textarea id="ask-message" className="textarea" name="message" rows={4} required />
        </div>
        <button className="btn btn--primary mk-sec-submit" type="submit">
          Send it to Destin
        </button>
      </FormspreeForm>
    </section>
  );
}
