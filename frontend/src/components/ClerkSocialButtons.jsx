import { useSignIn } from '@clerk/react';

const providers = [
  ['oauth_google', 'Continue with Google'],
  ['oauth_github', 'Continue with GitHub'],
  ['oauth_hugging_face', 'Continue with Hugging Face'],
];

export default function ClerkSocialButtons() {
  const { signIn, isLoaded } = useSignIn();
  const start = strategy => signIn.authenticateWithRedirect({
    strategy,
    redirectUrl: '/sso-callback',
    redirectUrlComplete: '/projects',
  });
  return (
    <div className="social-auth">
      <div className="social-divider"><span>or continue with</span></div>
      <div className="social-grid">
        {providers.map(([strategy, label]) => (
          <button key={strategy} className="btn btn-secondary social-btn" type="button" disabled={!isLoaded} onClick={() => start(strategy)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
