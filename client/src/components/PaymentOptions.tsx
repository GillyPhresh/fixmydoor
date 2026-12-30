import { createPortal } from "react-dom";
import { useRef, useState } from "react";
import { ArrowRight, CreditCard, X } from "lucide-react";
import { useDesignLanguage } from "./language";
import "./payment-options.css";

const brands = [
  { id: "stripe", name: "Stripe" },
  { id: "visa", name: "Visa" },
  { id: "mastercard", name: "Mastercard" },
  { id: "amex", name: "American Express" },
  { id: "discover", name: "Discover" },
];

export default function PaymentOptions() {
  const { local } = useDesignLanguage();
  const [selected, setSelected] = useState(brands[0]);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const open = (brand: typeof brands[number], button: HTMLButtonElement) => {
    trigger.current = button;
    setSelected(brand);
    dialog.current?.showModal();
  };
  return <>
    <span className="fd-payment-heading">{local("Payment options", "Options de paiement")}</span>
    <div className="fd-payment-brands" role="group" aria-label={local("Payment options", "Options de paiement")}>
      {brands.map(brand => <button type="button" key={brand.id} onClick={e => open(brand, e.currentTarget)}
        aria-label={local("Payment options with ", "Options de paiement avec ") + brand.name}>
        <img src={"/payment-brands/" + brand.id + ".svg"} alt="" width={brand.id === "stripe" ? 54 : 44} height={28}/>
      </button>)}
    </div>
    {createPortal(<dialog className="fd-payment-dialog" ref={dialog} onClose={()=>trigger.current?.focus()}
      onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}} aria-labelledby="fd-payment-title">
      <button type="button" className="fd-payment-close" onClick={()=>dialog.current?.close()} aria-label={local("Close", "Fermer")}><X size={19}/></button>
      <div className="fd-payment-top">
        <div className="fd-payment-logo"><img src={"/payment-brands/" + selected.id + ".svg"} alt="" /></div>
        <div><div className="fd-payment-kicker">{local("FixMyDoor Services", "Services FixMyDoor")}</div><h2 id="fd-payment-title">{selected.name}</h2></div>
      </div>
      <div className="fd-payment-body">
      <p>{local("Pay for an existing request using your invoice payment link or your customer account. For a new service, start a request to see the price and available checkout options.", "Payez une demande existante avec le lien de votre facture ou depuis votre compte client. Pour un nouveau service, commencez une demande pour voir le prix et les options de paiement.")}</p>
      <div className="fd-payment-actions">
        <a href="/portal/login"><CreditCard size={18}/>{local("Pay an existing invoice", "Payer une facture")}<ArrowRight size={17}/></a>
        <a href="/request-a-repair">{local("Request a new service", "Demander un service")}<ArrowRight size={17}/></a>
      </div>
      <small>{local("Stripe displays the payment methods available for your checkout.", "Stripe affiche les modes de paiement disponibles pour votre transaction.")}</small>
      </div>
    </dialog>, document.body)}
  </>;
}
