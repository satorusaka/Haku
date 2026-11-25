import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter } from "react-router"

import { createQueryClient } from "@/api/query-client"
import { App } from "@/app"
import { ThemeProvider } from "@/theme/theme"
import "@/styles.css"

const root = document.getElementById("root")
if (!root) throw new Error("Studio needs a #root element.")

const queryClient = createQueryClient()

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <QueryClientProvider client={queryClient}><App /></QueryClientProvider>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>
)
