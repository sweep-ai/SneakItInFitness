import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  applicationFormSteps,
  applicationDqCopy,
  getDisqualificationReason,
  APPLICATION_FORM_STORAGE_KEY,
  emptyApplicationFormData,
  isDisqualifiedLead,
  type ApplicationFormData,
  type ApplicationStep,
} from '../data/applicationForm';
import { socialLinks } from '../data/social';
import { submitApplication } from '../lib/submitApplication';
import { sendServerConversion, trackCompleteRegistration } from '../lib/metaPixel';
import { beginLeadTracking } from '../lib/conversionTracking';
import { useFunnelPaths } from '../lib/funnelPaths';
import { warmCalendlyAssets } from '../lib/calendly';
import { getPhoneValidationError, isValidEmail } from '../lib/validators';
import { PhoneField } from './PhoneField';
import './ApplicationForm.css';

/** Start warming Calendly once the lead is clearly in the quiz (reduces /booking wait). */
const CALENDLY_WARM_STEP_INDEX = 2;

const AUTO_ADVANCE_DELAY_MS = 500;

type ContactFieldKey = 'name' | 'email' | 'phone' | 'instagram';

function getContactFieldErrors(data: ApplicationFormData): Partial<Record<ContactFieldKey, string>> {
  const errors: Partial<Record<ContactFieldKey, string>> = {};
  const name = data.name.trim();
  const email = data.email.trim();
  const phone = data.phone.trim();
  const instagram = data.instagram.trim();

  if (!name) {
    errors.name = 'Please enter your full name.';
  }

  if (!email) {
    errors.email = 'Please enter your email address.';
  } else if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  const phoneError = getPhoneValidationError(phone);
  if (phoneError) {
    errors.phone = phoneError;
  }

  if (!instagram) {
    errors.instagram = 'Please enter your Instagram or Facebook.';
  }

  return errors;
}

function getStepValidationError(
  data: ApplicationFormData,
  step: ApplicationStep,
): string | null {
  if (!step.required) {
    return null;
  }

  switch (step.type) {
    case 'text':
    case 'longtext': {
      const value = data[step.id as keyof ApplicationFormData] as string;
      if (value.trim().length === 0) {
        return 'Please complete this question to continue.';
      }
      return null;
    }
    case 'yesno': {
      const value = data[step.id as keyof ApplicationFormData];
      if (value !== 'yes' && value !== 'no') {
        return 'Please complete this question to continue.';
      }
      return null;
    }
    case 'single': {
      const value = data[step.id as keyof ApplicationFormData] as string;
      if (value.length === 0) {
        return 'Please complete this question to continue.';
      }
      return null;
    }
    case 'contactDetails': {
      const fieldErrors = getContactFieldErrors(data);
      return fieldErrors.name ?? fieldErrors.email ?? fieldErrors.phone ?? fieldErrors.instagram ?? null;
    }
    case 'occupationAge': {
      if (data.occupation.trim().length === 0 || data.age.trim().length === 0) {
        return 'Please enter both your occupation and age to continue.';
      }
      return null;
    }
    default:
      return null;
  }
}

function isStepValid(data: ApplicationFormData, step: ApplicationStep): boolean {
  return getStepValidationError(data, step) === null;
}

function isChoiceStep(step: ApplicationStep): boolean {
  return step.type === 'yesno' || step.type === 'single';
}

function OptionCheckmark() {
  return (
    <span className="application-form-option-check" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none">
        <path
          d="M3 8.5 6.5 12 13 4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function ApplicationForm() {
  const navigate = useNavigate();
  const paths = useFunnelPaths();
  const advanceTimeoutRef = useRef<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'forward' | 'back'>('forward');
  const [data, setData] = useState<ApplicationFormData>(emptyApplicationFormData);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ContactFieldKey, string>>>({});
  const [confirmedOption, setConfirmedOption] = useState<string | null>(null);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDqSlide, setShowDqSlide] = useState(false);
  const [dqReason, setDqReason] = useState<string | null>(null);

  const step = applicationFormSteps[stepIndex];
  const isLastStep = stepIndex === applicationFormSteps.length - 1;
  const progress = showDqSlide
    ? 100
    : ((stepIndex + 1) / applicationFormSteps.length) * 100;
  const autoAdvanceStep = isChoiceStep(step);

  useEffect(() => {
    return () => {
      if (advanceTimeoutRef.current) {
        window.clearTimeout(advanceTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (stepIndex >= CALENDLY_WARM_STEP_INDEX) {
      warmCalendlyAssets();
    }
  }, [stepIndex]);

  const clearAdvanceTimeout = () => {
    if (advanceTimeoutRef.current) {
      window.clearTimeout(advanceTimeoutRef.current);
      advanceTimeoutRef.current = null;
    }
  };

  const updateField = <K extends keyof ApplicationFormData>(key: K, value: ApplicationFormData[K]) => {
    setData((current) => ({ ...current, [key]: value }));
    setError('');
    if (key === 'name' || key === 'email' || key === 'phone' || key === 'instagram') {
      setFieldErrors((current) => ({ ...current, [key]: undefined }));
    }
  };

  /** Opt-in checkbox — stamps the moment consent was given for the compliance record. */
  const handleSmsConsentChange = (checked: boolean) => {
    setData((current) => ({
      ...current,
      smsConsent: checked,
      smsConsentTimestamp: checked ? new Date().toISOString() : '',
    }));
  };

  const completeApplication = async (formData: ApplicationFormData) => {
    setIsSubmitting(true);
    setError('');
    // Warm during the submit network wait so /booking can init instantly.
    warmCalendlyAssets();

    try {
      await submitApplication(formData);
      try {
        sessionStorage.setItem(APPLICATION_FORM_STORAGE_KEY, JSON.stringify(formData));
      } catch {
        /* Prefill needs this. CompleteRegistration still fires below when storage is blocked. */
      }

      const [firstName, ...restName] = formData.name.trim().split(/\s+/);
      const leadUser = {
        email: formData.email,
        phone: formData.phone,
        firstName,
        lastName: restName.join(' ') || undefined,
      };
      // Opt-in = CompleteRegistration, qualified applicants only. Disqualified
      // applicants never fire it, so Meta optimizes on qualified leads.
      if (!isDisqualifiedLead(formData)) {
        const leadEventId = beginLeadTracking();
        if (leadEventId) {
          // CAPI now so the opt-in survives a closed tab. The pixel fires on /booking
          // with this same event id, so Meta keeps one CompleteRegistration.
          sendServerConversion('CompleteRegistration', leadEventId, leadUser);
        } else {
          // Booking page cannot see the id. Fire the one CompleteRegistration here.
          trackCompleteRegistration(leadUser);
        }
      }

      if (isDisqualifiedLead(formData)) {
        setDqReason(getDisqualificationReason(formData));
        setShowDqSlide(true);
      } else {
        navigate(paths.booking);
      }
    } catch (submitError) {
      const message =
        submitError instanceof Error
          ? submitError.message
          : 'Something went wrong submitting your application. Please try again.';
      setError(message);
    } finally {
      setIsSubmitting(false);
      setIsAdvancing(false);
      setConfirmedOption(null);
    }
  };

  const goToNextStep = (formData: ApplicationFormData = data) => {
    if (isLastStep) {
      void completeApplication(formData);
      return;
    }

    setSlideDirection('forward');
    setStepIndex((current) => current + 1);
    setConfirmedOption(null);
    setIsAdvancing(false);
    setError('');
  };

  const scheduleAutoAdvance = (optionId: string, formData?: ApplicationFormData) => {
    clearAdvanceTimeout();
    setConfirmedOption(optionId);
    setIsAdvancing(true);
    setError('');

    advanceTimeoutRef.current = window.setTimeout(() => {
      goToNextStep(formData);
    }, AUTO_ADVANCE_DELAY_MS);
  };

  const handleYesNoSelect = (value: 'yes' | 'no') => {
    if (isAdvancing) {
      return;
    }

    const nextData = { ...data, [step.id]: value } as ApplicationFormData;
    setData(nextData);
    scheduleAutoAdvance(value, nextData);
  };

  const handleSingleSelect = (optionId: string) => {
    if (isAdvancing) {
      return;
    }

    const nextData = { ...data, [step.id]: optionId } as ApplicationFormData;
    setData(nextData);
    scheduleAutoAdvance(optionId, nextData);
  };

  const handleNext = () => {
    if (step.type === 'contactDetails') {
      const contactErrors = getContactFieldErrors(data);
      if (Object.keys(contactErrors).length > 0) {
        setFieldErrors(contactErrors);
        return;
      }

      setFieldErrors({});
      goToNextStep();
      return;
    }

    const validationError = getStepValidationError(data, step);
    if (validationError) {
      setError(validationError);
      return;
    }

    goToNextStep();
  };

  const handleBack = () => {
    if (stepIndex === 0 || isAdvancing || isSubmitting || showDqSlide) {
      return;
    }

    clearAdvanceTimeout();
    setConfirmedOption(null);
    setIsAdvancing(false);
    setSlideDirection('back');
    setStepIndex((current) => current - 1);
    setError('');
    setFieldErrors({});
  };

  const getOptionClassName = (optionId: string, selected: boolean) => {
    const classes = ['application-form-option'];
    if (selected) {
      classes.push('application-form-option--selected');
    }
    if (confirmedOption === optionId) {
      classes.push('application-form-option--confirmed');
    }
    return classes.join(' ');
  };

  const renderContactField = (
    key: ContactFieldKey,
    inputProps: {
      id: string;
      type: string;
      placeholder: string;
    }
  ) => (
    <div className="application-form-contact-field">
      <input
        id={inputProps.id}
        className={`application-form-input${
          fieldErrors[key] ? ' application-form-input--error' : ''
        }`}
        type={inputProps.type}
        value={data[key]}
        placeholder={inputProps.placeholder}
        required
        aria-required="true"
        aria-invalid={fieldErrors[key] ? true : undefined}
        aria-describedby={fieldErrors[key] ? `${inputProps.id}-error` : undefined}
        onChange={(event) => updateField(key, event.target.value)}
      />
      {fieldErrors[key] && (
        <p id={`${inputProps.id}-error`} className="application-form-field-error" role="alert">
          {fieldErrors[key]}
        </p>
      )}
    </div>
  );

  const renderField = () => {
    switch (step.type) {
      case 'text':
        return (
          <input
            id={`application-${step.id}`}
            className="application-form-input"
            type="text"
            value={data[step.id as keyof ApplicationFormData] as string}
            placeholder={step.placeholder}
            onChange={(event) =>
              updateField(step.id as keyof ApplicationFormData, event.target.value)
            }
          />
        );
      case 'longtext':
        return (
          <textarea
            id={`application-${step.id}`}
            className="application-form-textarea"
            rows={6}
            value={data[step.id as keyof ApplicationFormData] as string}
            placeholder={step.placeholder}
            aria-describedby={step.hint ? `application-hint-${step.id}` : undefined}
            onChange={(event) =>
              updateField(step.id as keyof ApplicationFormData, event.target.value)
            }
          />
        );
      case 'occupationAge':
        return (
          <div className="application-form-contact-fields">
            <div className="application-form-contact-field">
              <input
                id="application-occupation"
                className="application-form-input"
                type="text"
                value={data.occupation}
                placeholder="Your occupation"
                onChange={(event) => updateField('occupation', event.target.value)}
              />
            </div>
            <div className="application-form-contact-field">
              <input
                id="application-age"
                className="application-form-input"
                type="text"
                inputMode="numeric"
                value={data.age}
                placeholder="Your age"
                onChange={(event) => updateField('age', event.target.value)}
              />
            </div>
          </div>
        );
      case 'yesno':
        return (
          <div className="application-form-yesno" role="group" aria-label={step.prompt}>
            {(['yes', 'no'] as const).map((value) => {
              const selected = data[step.id as keyof ApplicationFormData] === value;
              const confirmed = confirmedOption === value;
              const label =
                step.options?.find((option) => option.id === value)?.label ??
                (value === 'yes' ? 'Yes' : 'No');
              return (
                <button
                  key={value}
                  type="button"
                  disabled={isAdvancing && !confirmed}
                  className={getOptionClassName(value, selected)}
                  onClick={() => handleYesNoSelect(value)}
                >
                  {confirmed && <OptionCheckmark />}
                  <span className="application-form-option-label">{label}</span>
                </button>
              );
            })}
          </div>
        );
      case 'single':
        return (
          <div className="application-form-options">
            {step.options?.map((option) => {
              const selected = data[step.id as keyof ApplicationFormData] === option.id;
              const confirmed = confirmedOption === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isAdvancing && !confirmed}
                  className={getOptionClassName(option.id, selected)}
                  onClick={() => handleSingleSelect(option.id)}
                >
                  {confirmed ? <OptionCheckmark /> : <span className="application-form-option-key">{option.id}</span>}
                  <span className="application-form-option-label">{option.label}</span>
                </button>
              );
            })}
          </div>
        );
      case 'contactDetails':
        return (
          <div className="application-form-contact-fields">
            {renderContactField('name', {
              id: 'application-name',
              type: 'text',
              placeholder: 'Full name',
            })}
            {renderContactField('email', {
              id: 'application-email',
              type: 'email',
              placeholder: 'Best email',
            })}
            <PhoneField
              id="application-phone"
              value={data.phone}
              error={fieldErrors.phone}
              onChange={(value) => updateField('phone', value)}
            />
            {renderContactField('instagram', {
              id: 'application-instagram',
              type: 'text',
              placeholder: 'Instagram or Facebook',
            })}
            <label className="application-form-consent" htmlFor="application-sms-consent">
              <input
                id="application-sms-consent"
                type="checkbox"
                checked={data.smsConsent}
                onChange={(event) => handleSmsConsentChange(event.target.checked)}
              />
              <span>
                Text me about my application and coaching program at the number above (may
                include automated messages). Msg &amp; data rates may apply, frequency varies.
                Reply STOP to unsubscribe, HELP for help. Consent isn&apos;t required to apply.
              </span>
            </label>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <section
      id="application-form"
      className="application-form"
      aria-labelledby="application-form-title"
    >
      <div className="application-form-header">
        <h2 id="application-form-title" className="application-form-title">
          {showDqSlide ? (
            'Thanks For Stopping By'
          ) : (
            <>
              <span className="application-form-title-emphasis">Apply Here</span> to Start Your
              Transformation
            </>
          )}
        </h2>
        {!showDqSlide && (
          <>
            <p className="application-form-subtitle">
              Online 1:1 coaching · Built for Jewish adults · 2 min
            </p>
            <span className="application-form-progress">
              {stepIndex + 1} / {applicationFormSteps.length}
            </span>
          </>
        )}
      </div>

      <div
        className="application-form-progress-bar"
        role="progressbar"
        aria-valuenow={showDqSlide ? applicationFormSteps.length : stepIndex + 1}
        aria-valuemin={1}
        aria-valuemax={applicationFormSteps.length}
        aria-label="Application progress"
      >
        <div className="application-form-progress-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="application-form-step-panel">
        {showDqSlide ? (
          <div className="application-form-step-content application-form-dq">
            {(() => {
              const copy =
                dqReason === 'just_browsing'
                  ? applicationDqCopy.just_browsing
                  : applicationDqCopy.default;
              return (
                <>
                  <p className="application-form-dq-headline">{copy.headline}</p>
                  <p className="application-form-dq-subhead">{copy.subhead}</p>
                </>
              );
            })()}
            <div className="application-form-resources">
              {socialLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="application-form-resource-link"
                >
                  {link.displayLabel}
                </a>
              ))}
            </div>
          </div>
        ) : (
          <div
            key={stepIndex}
            className={`application-form-step-content${
              slideDirection === 'back' ? ' application-form-step-content--back' : ''
            }`}
          >
            <p className="application-form-question" id={`application-question-${step.id}`}>
              {step.prompt}
              {step.required && <span aria-hidden="true"> *</span>}
            </p>
            {step.hint ? (
              <p className="application-form-hint" id={`application-hint-${step.id}`}>
                {step.hint}
              </p>
            ) : null}

            <div
              className="application-form-field"
              role={step.type === 'single' ? 'radiogroup' : undefined}
              aria-labelledby={`application-question-${step.id}`}
            >
              {renderField()}
            </div>
          </div>
        )}
      </div>

      {error && (
        <p className="application-form-error" role="alert">
          {error}
        </p>
      )}

      {!showDqSlide && (
        <div className="application-form-actions">
          {stepIndex > 0 && (
            <button
              type="button"
              className="application-form-back"
              onClick={handleBack}
              disabled={isSubmitting}
            >
              Back
            </button>
          )}
          {!autoAdvanceStep && (
            <button
              type="button"
              className="application-form-next"
              onClick={handleNext}
              disabled={isSubmitting || (!isLastStep && step.required && !isStepValid(data, step))}
            >
              {isSubmitting ? 'Submitting...' : isLastStep ? 'Submit Application' : 'Continue'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
