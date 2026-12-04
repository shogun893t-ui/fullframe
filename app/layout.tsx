import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FullFrame — Instagram Resizer & Auto-Publisher",
  description: "Преоразмеряване (9:16, 4:5, 3:4) и директно публикуване в Instagram през Make.com",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="bg">
      <body className="antialiased min-h-screen bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
