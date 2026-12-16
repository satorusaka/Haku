import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { createBrowserRouter, RouterProvider } from "react-router"
import { declareWidgetFormat } from "@haku/browser"

import { createQueryClient } from "@/api/query-client"
import { App } from "@/app"
import { ThemeProvider } from "@/theme/theme"
import "@/styles.css"

const root = document.getElementById("root")
if (!root) throw new Error("Studio needs a #root element.")

// Studio edits v3 widgets only; a server on another widget format answers 409 CLIENT_UPDATE_REQUIRED.
declareWidgetFormat(3)

const queryClient = createQueryClient()
const router = createBrowserRouter([{ path: "*", element: <App /> }], {
  basename: import.meta.env.BASE_URL.replace(/\/$/, ""),
})

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>
    </ThemeProvider>
  </StrictMode>
)
