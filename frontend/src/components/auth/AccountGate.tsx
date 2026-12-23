import { Outlet } from "react-router-dom";
import SignOutScreen from "@/components/auth/SignOutScreen";
import { useAuth } from "@/contexts/AuthContext";

/** Around every route: until the server confirms a sign-out, no page may look signed out. */
export default function AccountGate() {
  const { signOut } = useAuth();
  return signOut ? <SignOutScreen phase={signOut} /> : <Outlet />;
}
