import "./globals.css";
import AuthGate from "@/components/AuthGate";

export const metadata = {
  title: "SE Browser Agent | Autonomous Multi-Agent SWE Canvas",
  description: "Autonomous Multi-Agent Software Engineering Pipeline built with Next.js, React, TypeScript, and LangGraph.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#07090D] text-[#F3F5F9] antialiased font-sans overflow-x-hidden min-h-screen">
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
