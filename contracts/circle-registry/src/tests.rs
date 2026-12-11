use super::*;
use soroban_sdk::{testutils::Address as _, vec};

struct Fixture<'a> {
    env: &'a Env,
    client: CircleRegistryClient<'a>,
    organizer: Address,
    second: Address,
    third: Address,
    circle: BytesN<32>,
    terms: BytesN<32>,
}

impl<'a> Fixture<'a> {
    fn new(env: &'a Env) -> Self {
        let contract = env.register(CircleRegistry, ());
        env.mock_all_auths();
        let organizer = Address::generate(env);
        let second = Address::generate(env);
        let third = Address::generate(env);
        let circle = BytesN::from_array(env, &[1; 32]);
        let terms = BytesN::from_array(env, &[2; 32]);
        let client = CircleRegistryClient::new(env, &contract);
        client.register_circle(
            &circle,
            &organizer,
            &vec![env, organizer.clone(), second.clone(), third.clone()],
            &2,
        );
        client.propose(&circle, &1, &terms);
        Self {
            env,
            client,
            organizer,
            second,
            third,
            circle,
            terms,
        }
    }
}

#[test]
fn quorum_requires_two_distinct_members_and_closes_the_round() {
    let env = Env::default();
    let f = Fixture::new(&env);
    let first = f.client.vote(&f.circle, &1, &f.terms, &f.organizer, &true);
    assert_eq!(first.approvals, 1);
    assert_eq!(first.status, RoundStatus::Open);
    assert_eq!(
        f.client
            .try_vote(&f.circle, &1, &f.terms, &f.organizer, &true),
        Err(Ok(RegistryError::DuplicateVote))
    );
    let second = f.client.vote(&f.circle, &1, &f.terms, &f.second, &true);
    assert_eq!(second.approvals, 2);
    assert_eq!(second.status, RoundStatus::Approved);
    assert_eq!(f.client.get_vote(&f.circle, &1, &f.second), Some(true));
    assert_eq!(
        f.client.try_vote(&f.circle, &1, &f.terms, &f.third, &true),
        Err(Ok(RegistryError::VotingClosed))
    );
    assert_eq!(f.client.get_round(&f.circle, &1), Some(second));
}

#[test]
fn changed_terms_and_outsiders_do_not_count() {
    let env = Env::default();
    let f = Fixture::new(&env);
    let outsider = Address::generate(f.env);
    assert_eq!(
        f.client.try_vote(&f.circle, &1, &f.terms, &outsider, &true),
        Err(Ok(RegistryError::NotMember))
    );
    let other_terms = BytesN::from_array(f.env, &[3; 32]);
    assert_eq!(
        f.client
            .try_vote(&f.circle, &1, &other_terms, &f.second, &true),
        Err(Ok(RegistryError::WrongTerms))
    );
    assert_eq!(
        f.client.try_propose(&f.circle, &1, &other_terms),
        Err(Ok(RegistryError::DuplicateProposal))
    );
    assert_eq!(f.client.get_round(&f.circle, &1).unwrap().approvals, 0);
}

#[test]
fn voting_requires_the_member_wallet_authorization() {
    let env = Env::default();
    let f = Fixture::new(&env);
    env.set_auths(&[]);
    assert!(f
        .client
        .try_vote(&f.circle, &1, &f.terms, &f.second, &true)
        .is_err());
    assert_eq!(f.client.get_vote(&f.circle, &1, &f.second), None);
    assert_eq!(f.client.get_round(&f.circle, &1).unwrap().approvals, 0);
}

#[test]
fn setup_requires_organizer_authorization() {
    let env = Env::default();
    let f = Fixture::new(&env);
    env.set_auths(&[]);
    let new_circle = BytesN::from_array(&env, &[4; 32]);
    assert!(f
        .client
        .try_register_circle(
            &new_circle,
            &f.organizer,
            &vec![&env, f.organizer.clone(), f.second.clone()],
            &2,
        )
        .is_err());
    assert!(f.client.get_circle(&new_circle).is_none());
    assert!(f.client.try_propose(&f.circle, &2, &f.terms).is_err());
    assert!(f.client.get_round(&f.circle, &2).is_none());
}

#[test]
fn two_rejections_close_a_three_member_round() {
    let env = Env::default();
    let f = Fixture::new(&env);
    f.client.vote(&f.circle, &1, &f.terms, &f.organizer, &false);
    let round = f.client.vote(&f.circle, &1, &f.terms, &f.second, &false);
    assert_eq!(round.rejections, 2);
    assert_eq!(round.status, RoundStatus::Declined);
    assert_eq!(
        f.client.try_vote(&f.circle, &1, &f.terms, &f.third, &true),
        Err(Ok(RegistryError::VotingClosed))
    );
}

#[test]
fn rejects_duplicate_members_and_weak_thresholds() {
    let env = Env::default();
    let f = Fixture::new(&env);
    let another = BytesN::from_array(&env, &[4; 32]);
    assert_eq!(
        f.client.try_register_circle(
            &another,
            &f.organizer,
            &vec![&env, f.organizer.clone(), f.organizer.clone()],
            &2
        ),
        Err(Ok(RegistryError::InvalidMembers))
    );
    assert_eq!(
        f.client.try_register_circle(
            &another,
            &f.organizer,
            &vec![&env, f.organizer.clone(), f.second.clone(), f.third.clone()],
            &1
        ),
        Err(Ok(RegistryError::InvalidThreshold))
    );
}
