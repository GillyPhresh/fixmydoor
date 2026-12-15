import { ArrowRight } from "lucide-react";
import "./service-ui.scss";

interface ServiceCardProps {
  href: string;
  image: string;
  alt: string;
  title: string;
  description: string;
  status?: string;
  action: string;
}

export default function ServiceCard({ href, image, alt, title, description, status, action }: ServiceCardProps) {
  return (
    <div className="service-card-column">
      <a className="card service-card" href={href}>
        <img className="card-img-top" src={image} alt={alt} width="960" height="720" loading="lazy" decoding="async" />
        <div className="card-body">
          {status && <small>{status}</small>}
          <h3 className="card-title">{title}</h3>
          <p className="card-text">{description}</p>
          <span className="service-card-action">{action}<ArrowRight size={17} aria-hidden="true" /></span>
        </div>
      </a>
    </div>
  );
}
