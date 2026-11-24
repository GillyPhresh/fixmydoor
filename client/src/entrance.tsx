import { createRoot, hydrateRoot } from "react-dom/client";
import Apex from "./pages/Apex";

const root = document.getElementById("root")!;
if (root.firstElementChild) hydrateRoot(root, <Apex />);
else createRoot(root).render(<Apex />);
