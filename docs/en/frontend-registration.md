**Language / Idioma:** [English](frontend-registration.md) · [Español](../frontend-registration.md)

# React user registration

[Installation guide](../../README.en.md) · [Validation and evidence — Spanish](../testing/registration.md) · [Symfony contract](api/authentication.md)

## Behavior

RegisterPage and RegisterForm reuse AuthLayout and shared login fields. The user provides name, email, password, and confirmation; the existing terms-acceptance checkbox is retained. Local validation complements authoritative Symfony validation.

The form calls authApi.register with username, email, password, and interfaceLocale. Language is captured from the provider on submission and also used in Accept-Language. Later selector changes do not alter the in-flight request. Email/name are trimmed; password is neither trimmed nor transformed. Confirmation and terms are not sent as part of the current contract.

Fields are disabled during submission. A synchronous ref prevents a second request. Requests are aborted on unmount and have a 20-second timeout. There are no automatic retries.

A validated 201 clears password fields and navigates with replace to /verify-email/pending. Registration neither authenticates nor saves a token. Passwords are not included in navigation, URLs, localStorage, or sessionStorage.

Client/server errors are stored as translation keys. A 409 identifies duplicate email; 422 errors map to known fields. Network failures, invalid responses, timeouts, and 5xx show an uncertain outcome: the backend saves the account before emailing, so missing a response does not prove creation failed.

## Initial account values

Symfony enforces these registration defaults regardless of extra client-supplied values:

- interfaceLocale: language selected at submission.
- preferredAudioLocale and preferredSubtitleLocale: null.
- subtitlesEnabled: false (0 in MySQL).
- theme: null.
- roles: [ROLE_USER].
- isVerified: false until the signed link is completed.

Changing the subtitlesEnabled default does not modify existing accounts. User defaults to false and RegisterController explicitly sets registration values.

## Validation and limits

Detailed evidence remains in [registration tests — Spanish](../testing/registration.md): 175 passing frontend tests, one optional session integration skipped by default, 3 Symfony unit tests with 63 assertions, passing lint/build, and real registration confirmed in MySQL. The user confirmed Gmail delivery, verification, result display, React registration, and duplicate-email handling with screenshots.

During development, Vite must remain running on localhost:5173 to open the post-verification redirect. /terminos and /privacidad require actual content before publicly exposing registration. The original registration card did not implement resending from the pending screen or extra email-client/production validation; subsequent contextual resend behavior is documented in the authentication contract.
