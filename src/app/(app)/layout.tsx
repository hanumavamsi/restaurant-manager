export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col flex-1 h-screen">{children}</div>;
}
