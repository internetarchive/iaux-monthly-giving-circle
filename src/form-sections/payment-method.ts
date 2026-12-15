/* eslint-disable arrow-body-style */
import { LitElement, html, nothing, css, TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import '@internetarchive/donation-form-section';
import '@internetarchive/donation-form/dist/src/form-elements/contact-form/contact-form.js';

import lockImg from '@internetarchive/icon-lock/index.js';

import '@internetarchive/donation-form/dist/src/form-elements/payment-selector.js';
import '@internetarchive/donation-form/dist/src/form-elements/credit-card-fields.js';

import '../form-sections/parts/braintree-manager';

import { PaymentProvider } from '@internetarchive/donation-form-data-models';

import type {
  BraintreeManagerInterface,
  HostingEnvironment,
} from '@internetarchive/donation-form';
import type { ContactForm } from '@internetarchive/donation-form/dist/src/form-elements/contact-form/contact-form.js';
import type { CreditCardFields } from '@internetarchive/donation-form/dist/src/form-elements/credit-card-fields.js';
import type { MonthlyPlan } from '../models/plan';
import '../presentational/donation-section-info';
import '../presentational/mgc-button';

import type { MGCButton } from '../presentational/mgc-button';
import '../presentational/mgc-update-status';
import type {
  MGCBraintreeManager,
  PaymentConfig,
} from '../form-sections/parts/braintree-manager';
import { PaymentMethodRequest } from '../models/payment-method-request';
import { VenmoPendingStorage } from '../utils/venmo-pending-storage';

// Braintree's paymentMethodType for credit card ('creditCard') differs from
// PaymentProvider.CreditCard ('Credit Card'), so we define it explicitly here.
const BRAINTREE_CREDITCARD_TYPE = 'creditCard' as const;

/**
 * <ia-mgc-edit-payment-method>
 * - collecting the data to send to the service
 *   - contact form
 *   - braintree manager
 *
 * - handles submission
 * - handles toggling the view between display and edit modes
 *
 */
@customElement('ia-mgc-edit-payment-method')
export class MGCEditPaymentMethod extends LitElement {
  @property({ type: Object }) plan?: MonthlyPlan;

  @property({ type: Object }) paymentConfig: PaymentConfig = {
    braintreeAuthToken: '',
    endpointManager: undefined,
    paymentClients: undefined,
    environment: 'Development' as HostingEnvironment.Development,
    venmoProfileId: '',
    googlePayMerchantId: '',
    referrer: '',
    origin: '',
  };

  @property({ type: String }) patronEmail: string = '';

  @property({ type: Boolean, reflect: true }) currentlyEditing?: boolean =
    false;

  @property({ type: String, reflect: true }) newPaymentMethod: string = '';

  @property({ type: Object }) braintreeManager?: BraintreeManagerInterface;

  @property({ type: String, reflect: true }) selectedPaymentProvider: string =
    '';

  @property({ type: Boolean }) paymentSelectorFirstUpdated: boolean = false;

  @property({ type: String }) updateMessage: string = '';

  @property({ type: String }) updateStatus: 'success' | 'fail' | '' = '';

  @property({ type: Object }) venmoPendingStorage?: VenmoPendingStorage;

  // Captured once a wallet provider (PayPal/Venmo/Apple Pay/Google Pay) fires
  // its authorized callback. Its presence is what enables the submit button for
  // those providers; the submit click then saves it. Credit Card doesn't use
  // this — it validates and builds its request on submit.
  @state() private authorizedPaymentMethodRequest?: PaymentMethodRequest;

  createRenderRoot() {
    return this;
  }

  override firstUpdated(): void {
    this.checkAndRestoreVenmoState();
  }

  private checkAndRestoreVenmoState(): void {
    if (!this.plan?.id) return;
    if (this.venmoPendingStorage?.getPending(this.plan.id)) {
      this.currentlyEditing = true;
      this.selectedPaymentProvider = PaymentProvider.Venmo;
    }
  }

  submitPaymentMethodChange(e: Event) {
    e.preventDefault();
  }

  private selectProvider(provider: string): void {
    this.selectedPaymentProvider = provider;
    // A previously authorized wallet nonce must not carry over to a different
    // method, so drop it whenever the selection changes.
    this.authorizedPaymentMethodRequest = undefined;
  }

  clearStatusMessaging() {
    this.updateMessage = '';
    this.updateStatus = '';
  }

  async paymentMethodUpdated(status: 'success' | 'fail') {
    this.updateStatus = status;
    this.updateMessage =
      status === 'success'
        ? 'Payment method updated'
        : 'Failed to update payment method, please try again';

    if (status === 'success') {
      this.currentlyEditing = false;
      this.selectedPaymentProvider = '';
      this.authorizedPaymentMethodRequest = undefined;
      return;
    }
    this.updateRequestButton.isDisabled = false;
  }

  get updateRequestButton(): MGCButton {
    return this.querySelector(
      'ia-mgc-button#edit-plan-payment-method-submit',
    ) as MGCButton;
  }

  get contactFormElement(): ContactForm | null {
    return this.querySelector('contact-form');
  }

  get contactFormSection(): TemplateResult {
    const headline =
      this.selectedPaymentProvider === PaymentProvider.Venmo
        ? 'Help us stay in touch'
        : 'Enter payment information';

    return html`
      <donation-form-section
        badgemode="hidebadge"
        headline=${headline}
        id="contactFormSection"
      >
        <div class="credit-card-fields">
          <slot
            style="
              display: block;
              width: 100%;
              border: 1px solid blue;
              height: inherit;
          "
          ></slot>
        </div>
      </donation-form-section>
    `;
  }

  get paymentFormSection(): TemplateResult | typeof nothing {
    return html``;
  }

  get creditCardElement(): ContactForm | null {
    return this.querySelector('contact-form');
  }

  get creditCardFieldsElement(): CreditCardFields | null {
    return this.querySelector('credit-card-fields');
  }

  get braintreeManagerElement(): MGCBraintreeManager | null {
    return this.querySelector('ia-mgc-braintree-manager');
  }

  get paymentMethodDetail(): string {
    const { paymentMethodType, paypalEmail, venmoUsername, cardType, last4 } =
      this.plan?.payment ?? {};
    if (paymentMethodType === PaymentProvider.PayPal) return paypalEmail ?? '';
    if (paymentMethodType === PaymentProvider.Venmo) return venmoUsername ?? '';
    return `${cardType} - ${last4}`;
  }

  private get submitHint(): string {
    switch (this.selectedPaymentProvider) {
      case '':
        return 'Choose a payment method above to enable this button.';
      case PaymentProvider.Venmo:
        return 'Use Pay with Venmo first, then this button will enable.';
      default:
        return 'Finish the steps above to enable this button.';
    }
  }

  render() {
    const displayContactForm =
      this.selectedPaymentProvider === PaymentProvider.CreditCard ||
      this.selectedPaymentProvider === PaymentProvider.Venmo;

    const displayCCFields =
      this.selectedPaymentProvider === PaymentProvider.CreditCard;

    const displayBraintreeManager = !!this.selectedPaymentProvider;

    // Credit Card can be submitted as soon as it's selected (fields are
    // validated on submit); the wallet providers can only be submitted once
    // they've authorized and handed us a payment method request.
    const submitEnabled =
      this.selectedPaymentProvider === PaymentProvider.CreditCard ||
      !!this.authorizedPaymentMethodRequest;

    return html`
      <style>
        ${this.styles}
      </style>
      <donation-form-section badgemode="hidebadge" headline="Payment method">
        ${!this.currentlyEditing
          ? html`<ia-mgc-form-section-info
              @editingRequested=${() => {
                this.currentlyEditing = true;
                this.clearStatusMessaging();
              }}
              ><span>
                ${this.plan?.payment?.paymentMethodType ===
                BRAINTREE_CREDITCARD_TYPE
                  ? 'Credit Card'
                  : this.plan?.payment?.paymentMethodType}:
                ${this.paymentMethodDetail}
              </span></ia-mgc-form-section-info
            >`
          : nothing}
        ${this.currentlyEditing
          ? html`
            <form id="edit-plan-payment-method" @submit=${this.submitPaymentMethodChange}>
              <payment-selector
                .paymentProviders=${this.braintreeManager?.paymentProviders}
                @firstUpdated=${(e: Event) => {
                  this.paymentSelectorFirstUpdated = true;
                  (e.target as any)?.showPaypalButton();
                }}
                @creditCardSelected=${() => {
                  this.selectProvider(PaymentProvider.CreditCard);
                }}
                @venmoSelected=${() => {
                  this.selectProvider(PaymentProvider.Venmo);
                }}
                @applePaySelected=${(e: CustomEvent) => {
                  this.selectProvider(PaymentProvider.ApplePay);
                  this.braintreeManagerElement?.startApplePayPayment(
                    e.detail.originalEvent,
                  );
                }}
                @googlePaySelected=${() => {
                  this.selectProvider(PaymentProvider.GooglePay);
                  this.braintreeManagerElement?.startGooglePayPayment();
                }}
                @paypalSelected=${() => {
                  this.selectProvider(PaymentProvider.PayPal);
                }}
                @resetPaymentMethod=${async () => {
                  this.selectProvider('');
                }}
                tabindex="0"
              >
                <div slot="paypal-button">
                  <div id="ia-mgc-paypal-button"></div>
                </div>
                <div
                  slot="credit-card-fields"
                  class="${displayCCFields ? '' : 'hidden'}"
                >
                  <credit-card-fields></credit-card-fields>
                </div>
              </payment-selector>

              <div class="${displayContactForm ? '' : 'hidden'}">
                <contact-form .donorEmail=${this.patronEmail}></contact-form>
              </div>

              <ia-mgc-braintree-manager
                class="${displayBraintreeManager ? '' : 'hidden'}"
                .displayCreditCard=${displayCCFields}
                .plan=${this.plan}
                .paymentConfig=${this.paymentConfig}
                .venmoPendingStorage=${this.venmoPendingStorage}
                @BraintreeManagerSetupComplete=${() => {
                  this.braintreeManager =
                    this.braintreeManagerElement?.braintreeManager;
                  this.braintreeManagerElement?.renderPayPalVaultButton();
                }}
                @PayPalVaultAuthorized=${(e: CustomEvent) => {
                  this.handlePayPalVaultAuthorized(e);
                }}
                @PayPalVaultError=${() => {
                  this.updateStatus = 'fail';
                  this.updateMessage = 'PayPal error, please try again';
                }}
                @VenmoAuthorized=${(e: CustomEvent) => {
                  this.handleVenmoAuthorized(e);
                }}
                @VenmoError=${() => {
                  this.showVenmoError('Venmo error, please try again');
                  // Re-dispatch with bubbles so ancestor components can react
                  // (e.g. close a loading/redirect modal).
                  this.dispatchEvent(
                    new CustomEvent('VenmoError', {
                      bubbles: true,
                      composed: true,
                    }),
                  );
                }}
                @GooglePayVaultAuthorized=${(e: CustomEvent) => {
                  this.handleGooglePayVaultAuthorized(e);
                }}
                @GooglePayError=${() => {
                  this.updateStatus = 'fail';
                  this.updateMessage = 'Google Pay error, please try again';
                }}
                @ApplePayVaultAuthorized=${(e: CustomEvent) => {
                  this.handleApplePayVaultAuthorized(e);
                }}
                @ApplePayError=${() => {
                  this.updateStatus = 'fail';
                  this.updateMessage = 'Apple Pay error, please try again';
                }}
              ></ia-mgc-braintree-manager>

              <ia-mgc-button
                id="edit-plan-payment-method-cancel"
                class="secondary"
                .clickHandler=${() => {
                  if (
                    this.selectedPaymentProvider === PaymentProvider.Venmo &&
                    this.plan?.id
                  ) {
                    this.venmoPendingStorage?.clearPending(this.plan.id);
                  }
                  this.currentlyEditing = false;
                  this.selectedPaymentProvider = '';
                  this.authorizedPaymentMethodRequest = undefined;
                  this.clearStatusMessaging();
                }}
                >Cancel</ia-mgc-button
              >
              <ia-mgc-button
                id="edit-plan-payment-method-submit"
                class="primary"
                type="submit"
                .isDisabled=${!submitEnabled}
                .clickHandler=${async (event: Event, iaButton: MGCButton) => {
                  const button = iaButton;
                  button.isDisabled = true;

                  // Wallet providers have already authorized by this point, so
                  // submit just saves the request captured on authorization.
                  if (
                    this.selectedPaymentProvider !== PaymentProvider.CreditCard
                  ) {
                    if (!this.authorizedPaymentMethodRequest) {
                      button.isDisabled = false;
                      return;
                    }
                    this.dispatchEvent(
                      new CustomEvent('UpdatePaymentMethod', {
                        detail: {
                          newPaymentMethodRequest:
                            this.authorizedPaymentMethodRequest,
                        },
                      }),
                    );
                    return;
                  }

                  // Credit card validates its hosted fields on submit. Both
                  // validations must run before bailing, otherwise an empty
                  // contact form short-circuits before the hosted fields
                  // ever get their own error state marked.
                  const isContactFormValid =
                    this.creditCardElement?.reportValidity();
                  const paymentMethodInfo =
                    (await this.braintreeManagerElement?.validateCreditCardFields()) as unknown as any;
                  if (!isContactFormValid || !paymentMethodInfo) {
                    button.isDisabled = false;
                    return;
                  }

                  const newPaymentMethodRequest = new PaymentMethodRequest({
                    paymentMethodInfo,
                    donorContactInfo: this.contactFormElement?.donorContactInfo,
                    paymentProvider: PaymentProvider.CreditCard,
                  });

                  this.dispatchEvent(
                    new CustomEvent('UpdatePaymentMethod', {
                      detail: { newPaymentMethodRequest },
                    }),
                  );
                }}
                >Update payment method</ia-mgc-button
              >
              ${
                this.selectedPaymentProvider === PaymentProvider.Venmo
                  ? html`<ia-mgc-button
                      id="edit-plan-payment-method-venmo-submit"
                      class="primary"
                      .clickHandler=${async (
                        _event: Event,
                        iaButton: MGCButton,
                      ) => {
                        const button = iaButton;
                        button.isDisabled = true;
                        const isContactFormValid =
                          this.contactFormElement?.reportValidity();
                        if (!isContactFormValid) {
                          button.isDisabled = false;
                          return;
                        }
                        this.dispatchEvent(
                          new CustomEvent('VenmoRedirectStarted', {
                            bubbles: true,
                            composed: true,
                          }),
                        );
                        await this.braintreeManagerElement?.startVenmoPayment();
                        button.isDisabled = false;
                      }}
                      >Pay with Venmo</ia-mgc-button
                    >`
                  : nothing
              }
              ${
                submitEnabled
                  ? nothing
                  : html`<p class="submit-hint">${this.submitHint}</p>`
              }
              <ia-mgc-update-status .status=${this.updateStatus}
                >${this.updateMessage}</ia-mgc-update-status
              ></ia-mgc-form-section-info>
              <div class="secure-process-note">
                ${lockImg} Your payment will be securely processed
              </div>
            </form>
          `
          : nothing}
      </donation-form-section>
    `;
  }

  showVenmoError(
    message: string = 'Venmo payment cancelled, please try again.',
  ): void {
    this.updateStatus = 'fail';
    this.updateMessage = message;
  }

  private handleVenmoAuthorized(e: CustomEvent): void {
    const { paymentMethodInfo } = e.detail;
    this.authorizedPaymentMethodRequest = new PaymentMethodRequest({
      paymentMethodInfo,
      donorContactInfo: this.contactFormElement?.donorContactInfo ?? {},
      paymentProvider: PaymentProvider.Venmo,
    });
  }

  private handleGooglePayVaultAuthorized(e: CustomEvent): void {
    const { paymentMethodInfo } = e.detail;
    this.authorizedPaymentMethodRequest = new PaymentMethodRequest({
      paymentMethodInfo,
      donorContactInfo: this.contactFormElement?.donorContactInfo ?? {},
      paymentProvider: PaymentProvider.GooglePay,
    });
  }

  private handleApplePayVaultAuthorized(e: CustomEvent): void {
    const { paymentMethodInfo } = e.detail;
    this.authorizedPaymentMethodRequest = new PaymentMethodRequest({
      paymentMethodInfo,
      donorContactInfo: this.contactFormElement?.donorContactInfo ?? {},
      paymentProvider: PaymentProvider.ApplePay,
    });
  }

  private handlePayPalVaultAuthorized(e: CustomEvent): void {
    const { paymentMethodInfo } = e.detail;
    const paypalEmail = paymentMethodInfo?.details?.email ?? '';
    const donorContactInfo = this.contactFormElement?.donorContactInfo ?? {
      customer: { email: paypalEmail },
    };
    this.authorizedPaymentMethodRequest = new PaymentMethodRequest({
      paymentMethodInfo,
      donorContactInfo,
      paymentProvider: PaymentProvider.PayPal,
    });
  }

  get styles() {
    return css`
      payment-selector {
        display: block;
        margin-bottom: 5px;
        padding-bottom: 10px;
      }

      ia-mgc-braintree-manager {
        display: block;
        margin: 10px 0;
      }

      .submit-hint {
        margin: 0.5em 0 0;
        font-size: 0.85em;
      }

      .secure-process-note {
        margin-top: 0.5em;
        font-size: 0.75em;
      }

      .secure-process-note svg {
        width: 1.2rem;
        height: 1.5rem;
        vertical-align: bottom;
      }

      .hidden {
        visibility: hidden;
        height: 1px;
        width: 1px;
      }

      #ia-mgc-paypal-button {
        opacity: 0.001;
        width: var(--paymentButtonWidth, 5rem);
        height: var(--paymentButtonHeight, 3.2rem);
        overflow: hidden;
      }
    `;
  }
}
