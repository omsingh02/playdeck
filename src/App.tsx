import { Toaster } from "@/components/ui/toaster";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SettingsProvider } from "@/contexts/SettingsContext";
import Index from "./pages/Index";

const App = () => (
  <SettingsProvider>
    <Toaster />
    <BrowserRouter>
      <Routes>
        {/* Index owns routing for "/" and "/play/:slug" so peer state
            survives navigation between the hub, lobby and a live game. */}
        <Route path="*" element={<Index />} />
      </Routes>
    </BrowserRouter>
  </SettingsProvider>
);

export default App;
