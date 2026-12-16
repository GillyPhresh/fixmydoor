import { ArrowRight, CheckCircle2, type LucideIcon } from "lucide-react";
import "./service-ui.scss";

interface ServiceCardProps {
  href: string;
  image: string;
  alt: string;
  title: string;
  description: string;
  status?: string;
  action: string;
  art?: string;
  icon?: LucideIcon;
  features?: string[];
}

export default function ServiceCard({
  href,
  image,
  alt,
  title,
  description,
  status,
  action,
  art,
  icon: Icon,
  features,
}: ServiceCardProps) {
  return (
    <div className="service-card-column">
      <a className="card service-card" href={href}>
        {art ? (
          <div aria-hidden="true" className={"service-art art-" + art} />
        ) : (
          <img
            className="card-img-top"
            src={image}
            alt={alt}
            width="960"
            height="720"
            loading="lazy"
            decoding="async"
          />
        )}
        <div className="card-body">
          {status && <small>{status}</small>}
          <h3 className="card-title">
            {Icon && <Icon aria-hidden="true" />}
            {title}
          </h3>
          <p className="card-text">{description}</p>
          {features && (
            <ul>
              {features.map(item => (
                <li key={item}>
                  <CheckCircle2 aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          )}
          <span className="service-card-action">
            <span>{action}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </span>
        </div>
      </a>
    </div>
  );
}
